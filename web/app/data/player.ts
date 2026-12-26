/** The clock of a replay. It lives outside React: the scene reads it on every frame. */
export type Player = { seconds: number; playing: boolean; speed: number; end: number }

export const speeds = [1, 2, 4]

/** Moves the clock on by `delta` real seconds. It stops by itself at the end. */
export function tick(player: Player, delta: number) {
  if (!player.playing) return
  player.seconds = Math.min(player.seconds + delta * player.speed, player.end)
  if (player.seconds === player.end) player.playing = false
}

export function toggle(player: Player) {
  if (!player.playing && player.seconds >= player.end) player.seconds = 0
  player.playing = !player.playing
}

export function seek(player: Player, seconds: number) {
  player.seconds = Math.min(Math.max(seconds, 0), player.end)
}
