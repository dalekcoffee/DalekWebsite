// Both values are in cents. Editing the offer must not move the threshold.
export function fairRange(requested) {
  if (requested < 1000) return 50
  // Start at $1 and add $1 per full $50 of requested cards, capped at $5.
  return Math.min(500, 100 + 100 * Math.floor(requested / 5000))
}
