export function lineMotion(
  index: number,
  activeIndex: number,
  reduceMotion: boolean,
): { opacity: number; transform: string } {
  if (reduceMotion) {
    return {
      opacity: index === activeIndex ? 1 : 0.55,
      transform: 'none',
    }
  }
  if (activeIndex < 0) {
    return { opacity: 0.42, transform: 'scale(0.96)' }
  }
  const distance = Math.abs(index - activeIndex)
  if (distance === 0) {
    return { opacity: 1, transform: 'scale(1.08)' }
  }
  return {
    opacity: Math.max(0.2, 0.7 - distance * 0.1),
    transform: `scale(${Math.max(0.9, 1.02 - distance * 0.025)})`,
  }
}
