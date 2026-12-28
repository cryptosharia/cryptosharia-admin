/** Same calendar day N months ahead, clamped to the month's last day (31 Aug + 6 = 28/29 Feb). */
export function addCalendarMonths(from: Date, months: number): Date {
	const result = new Date(from);
	const day = result.getDate();
	result.setDate(1);
	result.setMonth(result.getMonth() + months);
	const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
	result.setDate(Math.min(day, lastDay));
	return result;
}
