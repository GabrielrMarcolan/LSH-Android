// GM campaign tools (settings, NPC points, government intervention, mission bank, enemy register) and the audit log.
// The PC decides everything; this mirrors it. Lessons of 7b-1/7b-2: write() surfaces EVERY failure in `error`; a
// refused write re-reads what is on screen; screens never clear the shared error on unmount. The bank and the
// register re-read on focus too; the `campaign` frame and `resync` re-read everything loaded (audit included).
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/gmCampaign';
import type { AuditData, BankBody, BankForm, BankRow, CampaignData, EnemyBody, EnemyData } from '../api/gmCampaign';
import type { LshError } from '../api/client';

type Frame = { id?: number; type: string; data?: any };

type State = {
  campaign: CampaignData | null;
  bank: BankRow[] | null;
  bankForm: BankForm | null;
  enemies: EnemyData | null;
  audit: AuditData | null;
  /** null = not asked yet; false = the server answered 403 (the MAIS entry stays hidden). */
  auditAllowed: boolean | null;
  error: string | null;
  notice: string | null;
  loadCampaign(): Promise<void>;
  loadBank(): Promise<void>;
  loadBankForm(id?: number): Promise<void>;
  loadEnemies(): Promise<void>;
  loadAudit(): Promise<void>;
  /** Asks the audit log (one row) to learn whether the viewer may open it. */
  probeAudit(): Promise<void>;
  clearBankForm(): void;
  clearError(): void;
  setNotice(text: string | null): void;
  /** SAVE: only the keys whose value differs from what the server sent. */
  saveSettings(values: Record<string, number>): Promise<void>;
  setNpcPoints(name: string, balance: number): Promise<void>;
  government(): Promise<{ id: number; name: string }[]>;
  /** NEW (id null: everything) or EDIT (only the fields that differ from the loaded form; enemies only if changed). */
  saveBank(id: number | null, values: Record<string, string>, enemyIds: number[]): Promise<void>;
  deleteBank(id: number): Promise<void>;
  saveEnemy(body: EnemyBody): Promise<void>;
  deleteEnemy(id: number): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';
const sameIds = (a: number[], b: number[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

const initial = {
  campaign: null as CampaignData | null,
  bank: null as BankRow[] | null,
  bankForm: null as BankForm | null,
  enemies: null as EnemyData | null,
  audit: null as AuditData | null,
  auditAllowed: null as boolean | null,
  error: null as string | null,
  notice: null as string | null,
};

export const useGmCampaign = create<State>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** A load: sets the data unless the session was reset meanwhile; the failure is rethrown for the screen's retry. */
  async function load<T>(run: () => Promise<T>, apply: (r: T) => void): Promise<void> {
    const gen = generation;
    const r = await run();
    if (gen === generation) apply(r);
  }

  async function reloadLoaded(): Promise<void> {
    const s = get();
    const tasks: Promise<unknown>[] = [];
    if (s.campaign) tasks.push(s.loadCampaign());
    if (s.bank) tasks.push(s.loadBank());
    if (s.enemies) tasks.push(s.loadEnemies());
    if (s.audit) tasks.push(s.loadAudit());
    await Promise.all(tasks.map((p) => p.catch(() => {}))); // (what is shown stays when a re-read fails)
  }

  async function write<T>(run: () => Promise<T>, notice?: string): Promise<T> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      if (gen === generation) {
        set({ error: (e as { message?: string } | null)?.message || 'Could not reach the PC.' });
        if (isRuleRefusal(e)) await reloadLoaded(); // (the entry may be gone: what is on screen is re-read)
      }
      throw e;
    }
    if (gen !== generation) return out;
    if (notice) set({ notice });
    await reloadLoaded();
    return out;
  }

  return {
    ...initial,

    loadCampaign: () => load(api.campaign, (campaign) => set({ campaign })),
    loadBank: () => load(api.bank, (r) => set({ bank: r.missions })),
    loadBankForm: (id) => load(() => api.bankForm(id), (bankForm) => set({ bankForm })),
    loadEnemies: () => load(api.enemies, (enemies) => set({ enemies })),
    loadAudit: () => load(() => api.audit(), (audit) => set({ audit, auditAllowed: true })),
    async probeAudit() {
      const gen = generation;
      try {
        await api.audit(1);
        if (gen === generation) set({ auditAllowed: true });
      } catch (e) {
        // 403 = not allowed (hidden); anything else (offline...) leaves the entry as it was
        if (gen === generation && codeOf(e) === 'forbidden') set({ auditAllowed: false, audit: null });
      }
    },
    clearBankForm() { set({ bankForm: null }); },
    clearError() { if (get().error !== null) set({ error: null }); },
    setNotice(text) { set({ notice: text }); },

    async saveSettings(values) {
      const rows = get().campaign?.settings ?? [];
      const sent: Record<string, number> = {};
      for (const r of rows) if (r.key in values && values[r.key] !== r.value) sent[r.key] = values[r.key];
      if (Object.keys(sent).length === 0) { set({ notice: 'Nothing changed.' }); return; }
      await write(() => api.saveSettings(sent), 'Campaign settings saved.');
    },
    async setNpcPoints(name, balance) { await write(() => api.setNpcPoints(name, balance), 'NPC points saved.'); },
    async government() {
      const gen = generation;
      try {
        return (await api.government()).plots;
      } catch (e) {
        if (gen === generation) set({ error: (e as { message?: string } | null)?.message || 'Could not reach the PC.' });
        throw e;
      }
    },
    async saveBank(id, values, enemyIds) {
      const form = get().bankForm;
      const body: BankBody = {};
      if (id === null || !form) {
        Object.assign(body, values);
        body.enemy_ids = enemyIds;
      } else {
        for (const f of form.fields) if (f.key in values && values[f.key] !== f.value) body[f.key] = values[f.key];
        if (!sameIds(enemyIds, form.enemies.filter((e) => e.checked).map((e) => e.id))) body.enemy_ids = enemyIds;
        if (Object.keys(body).length === 0) { set({ notice: 'Nothing changed.' }); return; }
      }
      await write(() => (id === null ? api.createBank(body) : api.editBank(id, body)), id === null ? 'Mission added to the bank.' : 'Mission saved.');
    },
    async deleteBank(id) { await write(() => api.deleteBank(id), 'Mission removed from the bank.'); },
    async saveEnemy(body) { await write(() => api.saveEnemy(body), 'Enemy saved.'); },
    async deleteEnemy(id) { await write(() => api.deleteEnemy(id), 'Enemy deleted.'); },

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type === 'resync' || f?.type === 'campaign') await reloadLoaded();
    },

    reset() {
      generation += 1;
      set({ ...initial });
    },
  };
});

/** After a refused bank EDIT (the bank was re-read): true when the mission is no longer in the bank. */
export function bankMissionGone(id: number | null): boolean {
  const rows = useGmCampaign.getState().bank;
  return id !== null && rows !== null && !rows.some((r) => r.id === id);
}
