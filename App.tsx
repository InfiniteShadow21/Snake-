
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Direction, GameStatus, Point, Commentary, Difficulty, GameStage, FoodType } from './types';
import { GRID_SIZE as BASE_GRID_SIZE, DIFFICULTY_SETTINGS, COMMENTARY_COOLDOWN } from './constants';
import { getGameCommentary } from './services/geminiService';
import { audioService } from './services/audioService';
import { Trophy, Play, Pause, RotateCcw, MessageSquare, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Volume2, VolumeX, Cpu, Terminal, ShieldCheck, Zap, Activity, Info, Globe, Maximize2, Home, BarChart2, Apple } from 'lucide-react';

const HIGH_SCORE_KEY = 'neon-snake-high-score';
const TOTAL_APPLES_KEY = 'neon-snake-total-apples';
const EVOLUTION_SCORE_STEP = 200;

const isOpposite = (d1: Direction, d2: Direction) => {
  return (
    (d1 === Direction.UP && d2 === Direction.DOWN) ||
    (d1 === Direction.DOWN && d2 === Direction.UP) ||
    (d1 === Direction.LEFT && d2 === Direction.RIGHT) ||
    (d1 === Direction.RIGHT && d2 === Direction.LEFT)
  );
};

// Fix: Added missing BOOT_LOGS constant for the intro sequence
const BOOT_LOGS = [
  "INITIALIZING NEURAL NETWORK...",
  "LOADING WORLD GEOMETRY...",
  "CALIBRATING SENSORY INPUTS...",
  "ESTABLISHING GEMINI LINK...",
  "RESOURCES ALLOCATED",
  "SIMULATION READY"
];

const STAGE_METADATA: Record<GameStage, { label: string; info: string; gridSize: number }> = {
  [GameStage.MICRO]: { label: 'Micro World', info: 'Basic environment. Consume matter to evolve.', gridSize: 20 },
  [GameStage.MACRO]: { label: 'Macro World', info: 'Grid Expanded. Rare Golden Apples detected in perimeter zones.', gridSize: 30 },
  [GameStage.MEGA]: { label: 'Mega World', info: 'Seismic shifts detected. Geological obstacles (Rocks) formed.', gridSize: 40 },
  [GameStage.TITAN]: { label: 'Titan Realm', info: 'Maximum expansion. Stability failing. Survival is unlikely.', gridSize: 50 },
};

const App: React.FC = () => {
  const [showIntro, setShowIntro] = useState(true);
  const [bootLogIndex, setBootLogIndex] = useState(0);
  const [stage, setStage] = useState<GameStage>(GameStage.MICRO);
  const [gridSize, setGridSize] = useState(BASE_GRID_SIZE);
  const [snake, setSnake] = useState<Point[]>([{ x: 10, y: 10 }]);
  const [food, setFood] = useState<Point>({ x: 15, y: 15 });
  const [foodType, setFoodType] = useState<FoodType>(FoodType.NORMAL);
  const [rocks, setRocks] = useState<Point[]>([]);
  const [portal, setPortal] = useState<Point | null>(null);
  const [direction, setDirection] = useState<Direction>(Direction.RIGHT);
  const [status, setStatus] = useState<GameStatus>(GameStatus.IDLE);
  const [difficulty, setDifficulty] = useState<Difficulty>(Difficulty.MEDIUM);
  const [score, setScore] = useState(0);
  const [applesEatenSession, setApplesEatenSession] = useState(0);
  const [totalApples, setTotalApples] = useState(() => {
    const saved = localStorage.getItem(TOTAL_APPLES_KEY);
    return saved ? parseInt(saved, 10) : 0;
  });
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem(HIGH_SCORE_KEY);
    return saved ? parseInt(saved, 10) : 0;
  });
  const [animateHighScore, setAnimateHighScore] = useState(false);
  const [commentary, setCommentary] = useState<Commentary | null>(null);
  const [isLoadingCommentary, setIsLoadingCommentary] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [justAte, setJustAte] = useState(false);
  const [showBubble, setShowBubble] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const lastCommentTime = useRef<number>(0);
  const inputQueue = useRef<Direction[]>([]);
  const lastProcessedDirection = useRef<Direction>(Direction.RIGHT);
  const bubbleTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const logInterval = setInterval(() => {
      setBootLogIndex(prev => (prev < 5 ? prev + 1 : prev));
    }, 450);
    const timer = setTimeout(() => setShowIntro(false), 3200);
    return () => {
      clearTimeout(timer);
      clearInterval(logInterval);
    };
  }, []);

  const getCurrentSpeed = useCallback(() => {
    const config = DIFFICULTY_SETTINGS[difficulty];
    const baseSpeed = config.initialSpeed - (score / 20) * config.speedIncrement;
    const stageMultiplier = stage !== GameStage.MICRO ? 0.8 : 1.0;
    return Math.max(config.minSpeed, baseSpeed * stageMultiplier);
  }, [difficulty, score, stage]);

  const generateFood = useCallback((currentSnake: Point[], currentRocks: Point[], currentGridSize: number, currentStage: GameStage): { pos: Point; type: FoodType } => {
    let newFood: Point;
    let type = FoodType.NORMAL;

    // Area 2+ chance for Super Food
    if (currentStage !== GameStage.MICRO && Math.random() > 0.7) {
      type = FoodType.SUPER;
    }

    while (true) {
      if (type === FoodType.SUPER) {
        // High chance of being near edges
        const edge = Math.floor(Math.random() * 4);
        const margin = 2;
        const pos = Math.floor(Math.random() * (currentGridSize - margin * 2)) + margin;
        if (edge === 0) newFood = { x: pos, y: Math.random() > 0.5 ? 1 : currentGridSize - 2 };
        else newFood = { x: Math.random() > 0.5 ? 1 : currentGridSize - 2, y: pos };
      } else {
        newFood = {
          x: Math.floor(Math.random() * currentGridSize),
          y: Math.floor(Math.random() * currentGridSize),
        };
      }
      
      const isCollidingSnake = currentSnake.some(part => part.x === newFood.x && part.y === newFood.y);
      const isCollidingRock = currentRocks.some(rock => rock.x === newFood.x && rock.y === newFood.y);
      if (!isCollidingSnake && !isCollidingRock) break;
    }
    return { pos: newFood, type };
  }, []);

  const generateRocks = useCallback((currentSnake: Point[], currentGridSize: number, count: number): Point[] => {
    const newRocks: Point[] = [];
    const head = currentSnake[0];
    while (newRocks.length < count) {
      const rock = {
        x: Math.floor(Math.random() * currentGridSize),
        y: Math.floor(Math.random() * currentGridSize),
      };
      
      const isCollidingSnake = currentSnake.some(part => part.x === rock.x && part.y === rock.y);
      // Don't place rocks in front of the head
      const isNearHead = Math.abs(rock.x - head.x) < 3 && Math.abs(rock.y - head.y) < 3;
      
      if (!isCollidingSnake && !isNearHead) {
        newRocks.push(rock);
      }
    }
    return newRocks;
  }, []);

  const generatePortal = useCallback((currentGridSize: number): Point => {
    const edge = Math.floor(Math.random() * 4);
    const margin = 3;
    const range = currentGridSize - margin * 2;
    const pos = Math.floor(Math.random() * range) + margin;
    switch (edge) {
      case 0: return { x: pos, y: 0 };
      case 1: return { x: pos, y: currentGridSize - 1 };
      case 2: return { x: 0, y: pos };
      case 3: default: return { x: currentGridSize - 1, y: pos };
    }
  }, []);

  const triggerEvolution = useCallback(() => {
    setStatus(GameStatus.EVOLVING);
    setIsTransitioning(true);
    audioService.stopMusic();
    
    const stages = Object.values(GameStage);
    const currentIndex = stages.indexOf(stage);
    const nextStage = stages[Math.min(currentIndex + 1, stages.length - 1)];
    const newGridSize = STAGE_METADATA[nextStage].gridSize;
    
    setTimeout(() => {
      setStage(nextStage);
      setGridSize(newGridSize);
      setPortal(null);
      
      // Prevent smashing into walls: Move snake towards center of new area
      setSnake(prev => {
          const offsetX = Math.floor((newGridSize - gridSize) / 2);
          const offsetY = Math.floor((newGridSize - gridSize) / 2);
          return prev.map(p => ({
              x: p.x + offsetX,
              y: p.y + offsetY
          }));
      });

      // Area 3+ Rocks
      if (nextStage === GameStage.MEGA || nextStage === GameStage.TITAN) {
        setRocks(generateRocks(snake, newGridSize, 10));
      } else {
        setRocks([]);
      }
      
      const newFoodData = generateFood(snake, rocks, newGridSize, nextStage);
      setFood(newFoodData.pos);
      setFoodType(newFoodData.type);
    }, 1000);

    setTimeout(() => {
      setStatus(GameStatus.PLAYING);
      setIsTransitioning(false);
      audioService.startMusic(getCurrentSpeed());
      updateAICommentary(score);
    }, 4000); // 4 seconds total to let player read the change text
  }, [snake, score, stage, gridSize, rocks, getCurrentSpeed, generateFood, generateRocks]);

  const updateAICommentary = useCallback(async (currentScore: number, isGameOver: boolean = false) => {
    const now = Date.now();
    if (isGameOver || now - lastCommentTime.current > COMMENTARY_COOLDOWN) {
      lastCommentTime.current = now;
      setIsLoadingCommentary(true);
      const result = await getGameCommentary(currentScore, isGameOver);
      setCommentary({ text: result.text, timestamp: now, sentiment: result.sentiment });
      setIsLoadingCommentary(false);
      if (!isGameOver) {
        setShowBubble(true);
        if (bubbleTimeout.current) clearTimeout(bubbleTimeout.current);
        bubbleTimeout.current = setTimeout(() => setShowBubble(false), 3000);
      }
    }
  }, []);

  const handleGameOver = useCallback(async (finalScore: number) => {
    setStatus(GameStatus.GAME_OVER);
    setShowBubble(false);
    audioService.playGameOver();
    
    // Update Global Totals
    const newTotal = totalApples + applesEatenSession;
    setTotalApples(newTotal);
    localStorage.setItem(TOTAL_APPLES_KEY, newTotal.toString());

    if (finalScore > highScore) {
      setHighScore(finalScore);
      setAnimateHighScore(true);
      localStorage.setItem(HIGH_SCORE_KEY, finalScore.toString());
    }
    await updateAICommentary(finalScore, true);
  }, [highScore, totalApples, applesEatenSession, updateAICommentary]);

  const moveSnake = useCallback(() => {
    if (status !== GameStatus.PLAYING) return;

    let nextDir = lastProcessedDirection.current;
    if (inputQueue.current.length > 0) {
      const bufferedDir = inputQueue.current.shift();
      if (bufferedDir) {
        nextDir = bufferedDir;
        lastProcessedDirection.current = nextDir;
        setDirection(nextDir);
      }
    }

    setSnake(prevSnake => {
      const head = prevSnake[0];
      let newHead: Point;

      switch (nextDir) {
        case Direction.UP: newHead = { x: head.x, y: head.y - 1 }; break;
        case Direction.DOWN: newHead = { x: head.x, y: head.y + 1 }; break;
        case Direction.LEFT: newHead = { x: head.x - 1, y: head.y }; break;
        case Direction.RIGHT: newHead = { x: head.x + 1, y: head.y }; break;
        default: newHead = head;
      }

      // Check for Portal Collision
      if (portal) {
        const isAtGate = (portal.y === 0 || portal.y === gridSize - 1) 
          ? (newHead.y === portal.y && Math.abs(newHead.x - portal.x) <= 1)
          : (newHead.x === portal.x && Math.abs(newHead.y - portal.y) <= 1);
        if (isAtGate) {
          triggerEvolution();
          return prevSnake;
        }
      }

      // Collisions
      if (newHead.x < 0 || newHead.x >= gridSize || newHead.y < 0 || newHead.y >= gridSize) {
        handleGameOver(score);
        return prevSnake;
      }
      if (prevSnake.some(part => part.x === newHead.x && part.y === newHead.y)) {
        handleGameOver(score);
        return prevSnake;
      }
      if (rocks.some(rock => rock.x === newHead.x && rock.y === newHead.y)) {
        handleGameOver(score);
        return prevSnake;
      }

      const newSnake = [newHead, ...prevSnake];

      // Eating
      if (newHead.x === food.x && newHead.y === food.y) {
        audioService.playEat();
        setJustAte(true);
        setTimeout(() => setJustAte(false), 300);
        
        const points = foodType === FoodType.SUPER ? 20 : 10;
        const newScore = score + points;
        setScore(newScore);
        setApplesEatenSession(prev => prev + 1);
        
        const newFoodData = generateFood(newSnake, rocks, gridSize, stage);
        setFood(newFoodData.pos);
        setFoodType(newFoodData.type);
        
        // Spawn Portal logic - Infinite Loop every 200 points
        const stageEvolutionThreshold = (Object.values(GameStage).indexOf(stage) + 1) * EVOLUTION_SCORE_STEP;
        if (newScore >= stageEvolutionThreshold && !portal && stage !== GameStage.TITAN) {
          setPortal(generatePortal(gridSize));
        }

        if (newScore % 20 === 0) updateAICommentary(newScore);
      } else {
        newSnake.pop();
      }

      return newSnake;
    });
  }, [food, foodType, score, status, portal, stage, gridSize, rocks, handleGameOver, generateFood, triggerEvolution, updateAICommentary]);

  useEffect(() => {
    if (status !== GameStatus.PLAYING) return;
    const currentSpeed = getCurrentSpeed();
    const timer = setInterval(moveSnake, currentSpeed);
    audioService.stopMusic();
    audioService.startMusic(currentSpeed);
    return () => {
      clearInterval(timer);
      audioService.stopMusic();
    };
  }, [status, moveSnake, getCurrentSpeed]);

  useEffect(() => {
    if (status !== GameStatus.PLAYING) return;
    const interval = setInterval(() => {
      if (Math.random() > 0.4) updateAICommentary(score);
    }, 8000);
    return () => clearInterval(interval);
  }, [status, score, updateAICommentary]);

  const queueMove = useCallback((newDir: Direction) => {
    const lastPendingDir = inputQueue.current.length > 0 ? inputQueue.current[inputQueue.current.length - 1] : lastProcessedDirection.current;
    if (!isOpposite(newDir, lastPendingDir) && newDir !== lastPendingDir) {
      if (inputQueue.current.length < 2) inputQueue.current.push(newDir);
    }
  }, []);

  // Fix: Added missing togglePause function
  const togglePause = useCallback(() => {
    setStatus(prev => {
      if (prev === GameStatus.PLAYING) return GameStatus.PAUSED;
      if (prev === GameStatus.PAUSED) return GameStatus.PLAYING;
      return prev;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
        if (status === GameStatus.IDLE || status === GameStatus.GAME_OVER) startGame();
        else togglePause();
        return;
      }
      if (status !== GameStatus.PLAYING) return;
      let newDir: Direction | null = null;
      switch (e.key) {
        case 'ArrowUp': case 'w': case 'W': newDir = Direction.UP; break;
        case 'ArrowDown': case 's': case 'S': newDir = Direction.DOWN; break;
        case 'ArrowLeft': case 'a': case 'A': newDir = Direction.LEFT; break;
        case 'ArrowRight': case 'd': case 'D': newDir = Direction.RIGHT; break;
      }
      if (newDir) { e.preventDefault(); queueMove(newDir); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [status, togglePause, queueMove]);

  const startGame = () => {
    audioService.playStart();
    setStage(GameStage.MICRO);
    setGridSize(STAGE_METADATA[GameStage.MICRO].gridSize);
    setSnake([{ x: 10, y: 10 }]);
    setFood({ x: 15, y: 15 });
    setFoodType(FoodType.NORMAL);
    setRocks([]);
    setPortal(null);
    setDirection(Direction.RIGHT);
    lastProcessedDirection.current = Direction.RIGHT;
    inputQueue.current = [];
    setScore(0);
    setApplesEatenSession(0);
    setStatus(GameStatus.PLAYING);
    setCommentary(null);
    setShowBubble(false);
    setAnimateHighScore(false);
    lastCommentTime.current = 0;
  };

  const goToHome = () => {
    setStatus(GameStatus.IDLE);
    setAnimateHighScore(false);
  };

  const getBubbleStyle = () => {
    const head = snake[0];
    const top = (head.y / gridSize) * 100;
    const left = (head.x / gridSize) * 100;
    const isTooHigh = head.y < 5;
    const isTooRight = head.x > gridSize * 0.75;
    return {
      top: `${top}%`,
      left: `${left}%`,
      transform: `translate(${isTooRight ? '-100%' : '20%'}, ${isTooHigh ? '100%' : '-130%'})`,
    };
  };

  if (showIntro) {
    return (
      <div className="fixed inset-0 bg-[#020617] flex flex-col items-center justify-center z-[100] overflow-hidden">
        <div className="scanline" />
        <div className="flex flex-col items-center gap-4 relative">
          <div className="flex items-center gap-3 text-emerald-400/60 mb-8 animate-pulse">
            <Cpu size={24} />
            <span className="font-mono text-xs tracking-widest uppercase">Initializing Gemini AI</span>
          </div>
          <h1 className="text-6xl md:text-8xl font-orbitron font-bold text-white neon-text-emerald animate-flicker">
            NEON<span className="text-emerald-400">AI</span>
          </h1>
          <div className="mt-12 w-64 md:w-80 font-mono text-[10px] text-emerald-500/50 space-y-1">
            {BOOT_LOGS.slice(0, bootLogIndex + 1).map((log, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-emerald-500/30">[{new Date().toLocaleTimeString('en-US', { hour12: false })}]</span>
                <span>{log}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 transition-all duration-1000 ${isTransitioning ? 'animate-shake' : ''}`}>
      <div className="scanline" />
      
      {/* Dynamic Header HUD */}
      <div className={`w-full max-w-lg mb-6 relative z-10 transition-transform duration-1000 ${stage !== GameStage.MICRO ? 'scale-90 -translate-y-4' : ''}`}>
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900/50 backdrop-blur-md rounded-2xl border border-slate-800 shadow-2xl">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1">
              <Globe size={10} className="text-emerald-400" />
              {STAGE_METADATA[stage].label}
            </span>
            <span className="text-2xl font-orbitron font-bold text-emerald-400 neon-text-emerald">{score}</span>
          </div>
          
          <div className="flex items-center gap-2">
            {status !== GameStatus.IDLE && (
              <button onClick={goToHome} className="p-2 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700 transition-colors" title="Main Menu">
                <Home size={18} />
              </button>
            )}
            <div className={`flex items-center gap-2 px-4 py-2 bg-slate-800/80 rounded-xl border transition-all duration-500 ${animateHighScore ? 'border-amber-400 animate-high-score z-50' : 'border-slate-700'}`}>
              <Trophy className={`w-4 h-4 ${animateHighScore ? 'text-amber-400' : 'text-slate-400'}`} />
              <div className="flex flex-col">
                <span className={`text-[9px] font-semibold uppercase ${animateHighScore ? 'text-amber-400' : 'text-slate-400'}`}>Max Length</span>
                <span className="text-sm font-bold leading-none text-white">{Math.floor(highScore / 10) + 1}u</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Game Container */}
      <div className={`relative group z-10 transition-all duration-1000 ${isTransitioning ? 'animate-world-zoom' : ''}`}>
        <div className={`bg-slate-900 p-1.5 rounded-xl shadow-[0_0_50px_rgba(0,0,0,0.5)] border-2 transition-colors duration-1000 ${stage !== GameStage.MICRO ? 'border-indigo-500/40' : 'border-slate-800'}`}>
          <div className="grid-glow" />
          
          {/* Floating AI Bubble */}
          {status === GameStatus.PLAYING && showBubble && commentary && (
            <div className={`absolute z-[60] pointer-events-none px-3 py-2 rounded-xl border-2 backdrop-blur-md shadow-lg transition-all duration-300 max-w-[160px] ${commentary.sentiment === 'positive' ? 'border-emerald-500/30 bg-emerald-500/5' : commentary.sentiment === 'negative' ? 'border-rose-500/30 bg-rose-500/5' : 'border-slate-700 bg-slate-900/80'} animate-in fade-in zoom-in slide-in-from-bottom-2`} style={getBubbleStyle()}>
              <p className={`text-[11px] font-bold italic leading-tight text-center ${commentary.sentiment === 'positive' ? 'text-emerald-400' : commentary.sentiment === 'negative' ? 'text-rose-400' : 'text-slate-100'}`}>"{commentary.text}"</p>
            </div>
          )}

          <div 
            className="grid gap-px bg-slate-800/10 relative overflow-hidden"
            style={{ 
              gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
              width: `min(90vw, ${400 + gridSize * 2}px)`,
              height: `min(90vw, ${400 + gridSize * 2}px)`,
              transition: 'all 2s cubic-bezier(0.4, 0, 0.2, 1)'
            }}
          >
            {Array.from({ length: gridSize * gridSize }).map((_, i) => {
              const x = i % gridSize;
              const y = Math.floor(i / gridSize);
              const isSnake = snake.some(part => part.x === x && part.y === y);
              const isHead = snake[0].x === x && snake[0].y === y;
              const isFood = food.x === x && food.y === y;
              const isRock = rocks.some(r => r.x === x && r.y === y);
              
              const isPortal = portal && (
                  (portal.y === 0 || portal.y === gridSize - 1) 
                  ? (y === portal.y && Math.abs(x - portal.x) <= 1)
                  : (x === portal.x && Math.abs(y - portal.y) <= 1)
              );

              return (
                <div key={i} className={`relative rounded-[1px] transition-all duration-150
                    ${isSnake ? (isHead ? 'bg-emerald-400 z-10 scale-110 shadow-[0_0_20px_rgba(52,211,153,0.8)]' : 'bg-emerald-600/80') : 'bg-slate-900/40'}
                    ${isSnake && justAte ? 'animate-eat-pulse' : ''}
                    ${isFood ? (foodType === FoodType.SUPER ? 'bg-amber-400 z-10 animate-super-food' : 'bg-rose-500 z-10 animate-food-pulse') : ''}
                    ${isPortal ? 'bg-red-500 z-20 portal-glow scale-110' : ''}
                    ${isRock ? 'rock-texture z-10' : ''}
                  `}
                >
                  {isPortal && <div className="absolute inset-0 bg-red-600/50 blur-xl animate-pulse" />}
                  {isFood && <div className={`absolute inset-0 blur-md rounded-full ${foodType === FoodType.SUPER ? 'bg-amber-400/30' : 'bg-rose-400/20'}`} />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Status Overlays */}
        {status === GameStatus.IDLE && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-6 backdrop-blur-md bg-slate-950/60 rounded-xl transition-all duration-500">
            <div className="text-center bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full relative overflow-hidden">
              <div className="animate-float">
                <h1 className="text-3xl font-orbitron font-bold mb-1 text-white neon-text-emerald tracking-tighter">NEON SNAKE AI</h1>
                <div className="flex items-center justify-center gap-4 mb-8 text-[11px] font-mono text-slate-500 uppercase tracking-widest">
                  <div className="flex items-center gap-1"><BarChart2 size={12} /> Metrics System</div>
                  <div className="flex items-center gap-1"><Activity size={12} /> v4.5.0</div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-8">
                  <div className="bg-slate-800/50 p-3 rounded-2xl border border-slate-700/50">
                    <Apple size={16} className="text-rose-400 mb-1 mx-auto" />
                    <div className="text-[9px] text-slate-500 uppercase font-bold">Total Food</div>
                    <div className="text-lg font-orbitron text-white">{totalApples}</div>
                  </div>
                  <div className="bg-slate-800/50 p-3 rounded-2xl border border-slate-700/50">
                    <Maximize2 size={16} className="text-indigo-400 mb-1 mx-auto" />
                    <div className="text-[9px] text-slate-500 uppercase font-bold">Max Length</div>
                    <div className="text-lg font-orbitron text-white">{Math.floor(highScore / 10) + 1}</div>
                  </div>
                </div>

                <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold mb-4">Select Simulation Complexity</p>
                <div className="grid grid-cols-3 gap-2 mb-8">
                  {(Object.keys(Difficulty) as Array<keyof typeof Difficulty>).map((key) => {
                    const value = Difficulty[key];
                    return (
                      <button key={value} onClick={() => setDifficulty(value)} className={`py-2 px-1 text-[10px] font-orbitron font-bold rounded-xl border transition-all ${difficulty === value ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-lg' : 'bg-slate-800 text-slate-400 border-slate-700 hover:border-slate-500'}`}>
                        {value}
                      </button>
                    );
                  })}
                </div>

                <button onClick={startGame} className="group relative w-full flex items-center justify-center gap-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-4 rounded-2xl transition-all shadow-lg">
                  <Play className="fill-current w-5 h-5" />
                  <span className="tracking-widest">START SIMULATION</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {status === GameStatus.GAME_OVER && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-6 backdrop-blur-sm bg-slate-950/60 rounded-xl transition-all duration-500">
            <div className="text-center bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-xs w-full relative">
              <h2 className="text-3xl font-orbitron font-bold mb-2 text-rose-500 neon-text-rose">{animateHighScore ? 'NEW RECORD!' : 'CRASHED!'}</h2>
              <div className="mb-6">
                <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Final Score</p>
                <p className="text-5xl font-orbitron font-bold text-white">{score}</p>
              </div>
              <div className="flex gap-2">
                <button onClick={startGame} className="flex-1 flex items-center justify-center gap-2 bg-rose-500 hover:bg-rose-400 text-white font-bold py-3 rounded-2xl transition-all shadow-lg">
                  <RotateCcw size={18} /> RETRY
                </button>
                <button onClick={goToHome} className="p-3 bg-slate-800 text-slate-400 rounded-2xl border border-slate-700 hover:bg-slate-700">
                  <Home size={22} />
                </button>
              </div>
            </div>
          </div>
        )}
        
        {/* Evolution Overlay */}
        {status === GameStatus.EVOLVING && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-2xl pointer-events-none transition-all duration-1000">
            <div className="text-center px-6">
              <h2 className="text-4xl font-orbitron font-bold text-white animate-flicker">EVOLVING...</h2>
              <div className="h-px w-full bg-gradient-to-r from-transparent via-emerald-500 to-transparent my-4" />
              <p className="text-emerald-400 font-mono text-xs tracking-[0.2em] mb-2 uppercase">{STAGE_METADATA[stage].label} ACCESSING</p>
              <p className="text-slate-300 font-medium text-sm leading-relaxed max-w-xs animate-in fade-in slide-in-from-bottom-4 duration-1000">
                {STAGE_METADATA[stage].info}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Persistence Controls */}
      <div className="mt-8 flex flex-col items-center gap-4 z-10">
        <div className="flex gap-4 text-slate-500 text-[10px] font-mono opacity-50 uppercase tracking-tighter">
          <div className="flex items-center gap-1"><Terminal size={10} /> Link: Stable</div>
          <div className="flex items-center gap-1"><ShieldCheck size={10} /> Encrypted</div>
          <div className="flex items-center gap-1"><Activity size={10} /> {difficulty}</div>
        </div>
      </div>
    </div>
  );
};

export default App;
