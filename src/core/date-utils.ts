/**
 * Shared date formatting utilities.
 *
 * Feature:
 * Centralized YYYY-MM-DD formatting used by commands and database.
 */

/**
 * Formats a Date object as YYYY-MM-DD.
 *
 * Feature:
 * Returns date string in the format used by the database.
 *
 * Args:
 * - date: Date object to format
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
export const formatDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Gets today's date in YYYY-MM-DD format.
 *
 * Feature:
 * Returns the current date in the format used by the database.
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
export const getTodayDate = (): string => formatDate(new Date());
