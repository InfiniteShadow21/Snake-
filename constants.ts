
import { Difficulty } from './types';

export const GRID_SIZE = 20;
export const COMMENTARY_COOLDOWN = 4000; // 4 seconds between AI comments

export interface DifficultyConfig {
  initialSpeed: number;
  minSpeed: number;
  speedIncrement: number;
}

export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultyConfig> = {
  [Difficulty.EASY]: {
    initialSpeed: 200,
    minSpeed: 100,
    speedIncrement: 1,
  },
  [Difficulty.MEDIUM]: {
    initialSpeed: 150,
    minSpeed: 60,
    speedIncrement: 2,
  },
  [Difficulty.HARD]: {
    initialSpeed: 100,
    minSpeed: 40,
    speedIncrement: 4,
  },
};
