import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useRef, type PointerEvent } from 'react'
import { showMain, startEdgeDrag } from '../../services/windowService'
import { useVisual } from '../../stores/runtime'

const dragThresholdPx = 5

export function EdgeTriggerView() {
  const native = isTauri()
  const mode = useVisual(s => s.edgeTriggerMode)
  const delay = useVisual(s => s.edgeHoverDelayMs)
  const stripVisible = useVisual(s => s.edgeStripVisible)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const drag = useRef<{ startY: number; started: boolean } | null>(null)
  const suppressClick = useRef(false)

  const cancelHover = () => clearTimeout(hoverTimer.current)

  useEffect(() => {
    const stop = useVisual.subscribe(state => {
      if (!state.visible) cancelHover()
    })
    return () => {
      cancelHover()
      stop()
    }
  }, [])

  const open = () => {
    cancelHover()
    void showMain(true).catch(console.error)
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    suppressClick.current = false
    if (event.button !== 0) return
    drag.current = { startY: event.clientY, started: false }
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.started || !event.buttons) return
    if (Math.abs(event.clientY - current.startY) < dragThresholdPx) return
    current.started = true
    suppressClick.current = true
    cancelHover()
    if (native) void startEdgeDrag().catch(console.error)
  }

  const onPointerUp = () => {
    drag.current = null
  }

  return <div className="edge-trigger-shell">
    <button
      type="button"
      className="edge-trigger-zone"
      data-strip-visible={stripVisible}
      aria-label="唤出 LumiDesk 侧栏，按住可上下拖动位置"
      title={mode === 'hover' ? '悬停或点击滑出 LumiDesk，按住上下拖动调位置' : '点击滑出 LumiDesk，按住上下拖动调位置'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerEnter={() => {
        if (mode === 'hover') {
          cancelHover()
          hoverTimer.current = setTimeout(open, delay)
        }
      }}
      onPointerLeave={cancelHover}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false
          return
        }
        open()
      }}
    >
      <span className="edge-trigger-pill" />
    </button>
  </div>
}
