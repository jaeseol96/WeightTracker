import { computed, Injectable, signal } from '@angular/core';
import { WeightEntry } from '../models/weight-entry.model';
import { WeightUnit } from '../models/weight-value.model';

const STORAGE_KEY = 'checkin-data-v1';
const DEFAULT_UNIT: WeightUnit = 'lb';
const EMPTY_ENTRIES: CheckinData['entries'] = [];

interface CheckinData {
    readonly entries: readonly Readonly<WeightEntry>[];
    readonly preferences: { readonly weightUnit: WeightUnit };
}

type SaveResult =
    { ok: true } | { ok: false; reason: 'load-failed' | 'invalid-data' | 'write-failed' };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWeightUnit(value: unknown): value is WeightUnit {
    return value === 'kg' || value === 'lb';
}

function isCalendarDate(value: unknown): boolean {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isWeightEntry(value: unknown): value is WeightEntry {
    if (!isRecord(value)) {
        return false;
    }

    const { date, weight, unit } = value;
    return (
        isCalendarDate(date) &&
        typeof weight === 'number' &&
        Number.isFinite(weight) &&
        weight > 0 &&
        isWeightUnit(unit)
    );
}

function normalizeData(value: unknown): CheckinData | null {
    if (!isRecord(value)) {
        return null;
    }

    const { entries, preferences } = value;
    if (!Array.isArray(entries) || !isRecord(preferences)) {
        return null;
    }

    const { weightUnit } = preferences;
    if (!isWeightUnit(weightUnit)) {
        return null;
    }

    const entriesByDate = new Map<string, WeightEntry>();
    for (const entry of entries) {
        if (!isWeightEntry(entry) || entriesByDate.has(entry.date)) {
            return null;
        }

        const { date, weight, unit } = entry;
        entriesByDate.set(date, { date, weight, unit });
    }

    const sortedEntries = [...entriesByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    return { entries: sortedEntries, preferences: { weightUnit } };
}

@Injectable({ providedIn: 'root' })
export class CheckinDataService {
    private readonly state = signal<CheckinData | null>(this.load());

    readonly snapshot = this.state.asReadonly();
    readonly entries = computed(() => this.snapshot()?.entries ?? EMPTY_ENTRIES);
    readonly currentUnit = computed(() => this.snapshot()?.preferences.weightUnit ?? DEFAULT_UNIT);
    readonly latestEntry = computed(() => this.entries().at(-1));
    readonly previousEntry = computed(() => this.entries().at(-2));

    addEntry(entry: WeightEntry): SaveResult {
        const entries = this.entries().filter((current) => current.date !== entry.date);
        return this.replaceData({
            entries: [...entries, entry],
            preferences: { weightUnit: this.currentUnit() },
        });
    }

    removeEntry(entry: WeightEntry): SaveResult {
        return this.replaceData({
            entries: this.entries().filter((current) => current.date !== entry.date),
            preferences: { weightUnit: this.currentUnit() },
        });
    }

    setDefaultUnit(weightUnit: WeightUnit): SaveResult {
        return this.replaceData({ entries: this.entries(), preferences: { weightUnit } });
    }

    replaceData(data: CheckinData): SaveResult {
        if (this.snapshot() === null) {
            return { ok: false, reason: 'load-failed' };
        }

        const next = normalizeData(data);
        if (next === null) {
            return { ok: false, reason: 'invalid-data' };
        }

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            return { ok: false, reason: 'write-failed' };
        }

        this.state.set(next);
        return { ok: true };
    }

    private load(): CheckinData | null {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored !== null) {
                return normalizeData(JSON.parse(stored));
            }

            const entries: unknown = JSON.parse(localStorage.getItem('entries') ?? '[]');
            const legacyUnit = localStorage.getItem('weight-unit');
            const weightUnit = isWeightUnit(legacyUnit) ? legacyUnit : DEFAULT_UNIT;
            return normalizeData({ entries, preferences: { weightUnit } });
        } catch {
            return null;
        }
    }
}
