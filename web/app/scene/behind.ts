/**
 * How long the graphics card takes to finish a frame, in seconds. The browser can ask for 60 frames a second while the
 * card is still busy with older ones, and then the time between two frames says everything is fine when it isn't.
 * Looked at once per frame, so it can't tell anything shorter than that.
 */
export function createBehind(gl: WebGL2RenderingContext) {
  let fence: WebGLSync | null = null
  let [since, last] = [0, 0]
  return {
    /** At the start of a frame. */
    look(now: number) {
      if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
        gl.deleteSync(fence)
        fence = null
        last = (now - since) / 1000
      }
      return last
    },
    /** The card started over, and what it was asked before is lost. */
    forget() {
      fence = null
      last = 0
    },
    /** After everything was drawn. */
    mark(now: number) {
      if (fence) return
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
      since = now
    },
  }
}
