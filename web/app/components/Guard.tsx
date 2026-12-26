import { Component, type ReactNode } from 'react'

/** If the 3D view can't start (no WebGL, or its code didn't load), the page goes on without it. */
export class Guard extends Component<{ onFail: () => void; children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
