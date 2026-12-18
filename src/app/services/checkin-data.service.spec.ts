import { CheckinDataService } from './checkin-data.service';

describe('CheckinDataService', () => {
    const storageKey = 'checkin-data-v1';
    const original = {
        entries: [{ date: '2026-02-07', weight: 155.2, unit: 'lb' }],
        preferences: { weightUnit: 'kg' },
    } as const;
    const restored = {
        entries: [
            { date: '2026-02-06', weight: 70.5, unit: 'kg' },
            { date: '2026-02-08', weight: 155, unit: 'lb' },
        ],
        preferences: { weightUnit: 'lb' },
    } as const;

    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('loads both legacy keys and creates the shared record on the first successful save', () => {
        localStorage.setItem('entries', JSON.stringify(original.entries));
        localStorage.setItem('weight-unit', 'kg');

        const service = new CheckinDataService();

        expect(service.snapshot()).toEqual(original);
        expect(localStorage.getItem(storageKey)).toBeNull();
        expect(service.setDefaultUnit('lb')).toEqual({ ok: true });
        expect(new CheckinDataService().snapshot()).toEqual({
            entries: original.entries,
            preferences: { weightUnit: 'lb' },
        });
        expect(localStorage.getItem('weight-unit')).toBe('kg');
    });

    it('replaces both fields in one write and reloads the sorted entries with their original units', () => {
        const service = new CheckinDataService();
        const write = jest.spyOn(Storage.prototype, 'setItem');

        expect(
            service.replaceData({ ...restored, entries: [...restored.entries].reverse() }),
        ).toEqual({ ok: true });

        expect(write).toHaveBeenCalledTimes(1);
        expect(service.snapshot()).toEqual(restored);
        expect(service.latestEntry()).toEqual(restored.entries[1]);
        expect(service.previousEntry()).toEqual(restored.entries[0]);
        expect(new CheckinDataService().snapshot()).toEqual(restored);
    });

    it('preserves saved and visible data when writing a restore fails', () => {
        localStorage.setItem(storageKey, JSON.stringify(original));
        const service = new CheckinDataService();
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Storage quota exceeded');
        });

        expect(service.replaceData(restored)).toEqual({ ok: false, reason: 'write-failed' });

        expect(service.snapshot()).toEqual(original);
        expect(new CheckinDataService().snapshot()).toEqual(original);
    });

    it.each([
        { name: 'an impossible date', entries: [{ ...original.entries[0], date: '2026-02-30' }] },
        { name: 'a duplicate date', entries: [original.entries[0], original.entries[0]] },
    ])('rejects a restore containing $name without writing it', ({ entries }) => {
        localStorage.setItem(storageKey, JSON.stringify(original));
        const service = new CheckinDataService();
        const write = jest.spyOn(Storage.prototype, 'setItem');

        expect(service.replaceData({ ...restored, entries })).toEqual({
            ok: false,
            reason: 'invalid-data',
        });

        expect(write).not.toHaveBeenCalled();
        expect(service.snapshot()).toEqual(original);
    });

    it('blocks saves when the shared record is invalid even if legacy data is available', () => {
        localStorage.setItem('entries', JSON.stringify(original.entries));
        localStorage.setItem(storageKey, '{"entries":[]}');
        const service = new CheckinDataService();

        expect(service.snapshot()).toBeNull();
        expect(service.replaceData(restored)).toEqual({ ok: false, reason: 'load-failed' });
        expect(localStorage.getItem(storageKey)).toBe('{"entries":[]}');
    });
});
