'use client';

import { useEffect, useRef, useState } from 'react';

import { ControlPanel } from './control-panel';
import { createRenderer } from './renderer';
import { createPanelStore } from './store';

export interface ExampleProps {
  onStatusChange?: (status: { state: 'initializing' | 'ready' | 'unsupported'; message?: string }) => void;
}

export function Example({ onStatusChange }: ExampleProps = {}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [store] = useState(createPanelStore);
  const [webgpuState, setWebgpuState] = useState<'initializing' | 'ready' | 'unsupported'>('initializing');
  const [webgpuError, setWebgpuError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!canvas || !scroller || !content) return;

    let active = true;
    const handleFailure = (error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : String(error || 'WebGPU unavailable');
      setWebgpuState('unsupported');
      setWebgpuError(message);
      onStatusChange?.({ state: 'unsupported', message });
    };
    const renderer = createRenderer({ canvas, scroller, content, store, onError: handleFailure });
    renderer.ready.then(
      () => {
        if (!active) return;
        setWebgpuState('ready');
        setWebgpuError(null);
        onStatusChange?.({ state: 'ready' });
      },
      handleFailure,
    );

    return () => {
      active = false;
      renderer.dispose();
    };
  }, [store, onStatusChange]);

  return (
    <div data-webgpu={webgpuState} className="relative h-full w-full overflow-hidden bg-[#cdc8c1]">
      {/* The example's only scroll root: PortalGL treats it as the page. */}
      <div ref={scrollerRef} className="absolute inset-0 overflow-x-hidden overflow-y-auto">
        {webgpuState === 'unsupported' && (
          <div className="mx-auto mt-3 max-w-[600px] px-4 sm:px-8">
            <div className="rounded-[16px] border border-[#b5aea5] bg-[#d8d2cb] px-4 py-2.5 text-[12px] text-[#45413b] shadow-sm">
              <strong>WebGPU tidak aktif di WebView perangkat ini.</strong> Menampilkan kontrol Physical UI dalam mode fallback.
              {webgpuError ? <span className="block opacity-75">{webgpuError}</span> : null}
            </div>
          </div>
        )}
        {/* overflow: clip keeps the overscanned canvas from lengthening the scroll. */}
        <div ref={contentRef} className="relative min-h-full [overflow:clip]">
          <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 block w-full" />
          <ControlPanel store={store} />
        </div>
      </div>
    </div>
  );
}

export default Example;
