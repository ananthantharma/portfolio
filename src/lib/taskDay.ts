const DAY_ALONE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A due date is a day. The phone app sends it alone ("2026-12-28"), which on its own would be stored as midnight in
 * London: the evening before for anyone in America. At noon it is the same day nearly everywhere.
 */
export const dueForStore = (value: unknown) => (typeof value === 'string' && DAY_ALONE.test(value) ? `${value}T12:00:00.000Z` : value);
