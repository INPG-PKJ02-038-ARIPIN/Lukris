import './physical-ui.css';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Example } from './index';

export interface PhysicalUiMountHandle {
  unmount(): void;
}

export interface PhysicalUiMountOptions {
  onStatusChange?: (status: { state: 'initializing' | 'ready' | 'unsupported'; message?: string }) => void;
}

export function mountPhysicalUi(container: HTMLElement, options?: PhysicalUiMountOptions): PhysicalUiMountHandle {
  let unmounted = false;
  let root: Root | null = createRoot(container);

  options?.onStatusChange?.({ state: 'initializing' });

  root.render(
    <StrictMode>
      <Example onStatusChange={options?.onStatusChange} />
    </StrictMode>,
  );

  return {
    unmount() {
      if (unmounted) return;
      unmounted = true;
      try {
        root?.unmount();
      } finally {
        root = null;
      }
    },
  };
}
