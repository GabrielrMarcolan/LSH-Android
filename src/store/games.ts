import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import type { PhoneInvite } from '../api/invite';

export type SavedGame = PhoneInvite & { host: string; lastUsed: string };

const KEY = 'games';

type GamesState = {
  games: SavedGame[];
  load(): Promise<void>;
  save(game: SavedGame): Promise<void>;
  forget(gameId: string): Promise<void>;
  touch(gameId: string, host: string): Promise<void>;
};

async function persist(games: SavedGame[]): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(games));
}

export const useGames = create<GamesState>((set, get) => ({
  games: [],
  async load() {
    let games: SavedGame[] = [];
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) games = parsed;
    } catch { /* unreadable: start empty */ }
    set({ games });
  },
  async save(game) {
    const others = get().games.filter((g) => g.gameId !== game.gameId);
    const idx = get().games.findIndex((g) => g.gameId === game.gameId);
    const games = idx >= 0 ? get().games.map((g) => (g.gameId === game.gameId ? game : g)) : [...others, game];
    set({ games });
    await persist(games);
  },
  async forget(gameId) {
    const game = get().games.find((g) => g.gameId === gameId);
    // Lazy require: session.ts imports the client, which imports this store.
    if (game) await (require('./session') as typeof import('./session')).revokeGame(game);
    const games = get().games.filter((g) => g.gameId !== gameId);
    set({ games });
    await persist(games);
  },
  async touch(gameId, host) {
    const games = get().games.map((g) => (g.gameId === gameId ? { ...g, host, lastUsed: new Date().toISOString() } : g));
    set({ games });
    await persist(games);
  },
}));
