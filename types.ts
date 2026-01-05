export type Point = {
  x: number;
  y: number;
};

export enum Direction {
  UP = 'UP',
  DOWN = 'DOWN',
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
}

export enum GameStatus {
  IDLE = 'IDLE',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAME_OVER = 'GAME_OVER',
  EVOLVING = 'EVOLVING',
}

export enum GameStage {
  MICRO = 'MICRO',
  MACRO = 'MACRO',
  MEGA = 'MEGA',
  TITAN = 'TITAN',
}

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export interface Commentary {
  text: string;
  timestamp: number;
  sentiment: 'positive' | 'negative' | 'neutral';
}

export enum FoodType {
  NORMAL = 'NORMAL',
  SUPER = 'SUPER',
}