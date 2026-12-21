import { useState, type DragEvent, type ReactNode } from 'react';

export interface DropZoneProps {
  onFile: (file: File) => void;
  children: ReactNode;
}

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

/** Accepts a dropped file anywhere over its children and shows a hint while dragging. */
export function DropZone({ onFile, children }: DropZoneProps) {
  // Counts nested dragenter/dragleave pairs so moving over child elements does not flicker.
  const [dragDepth, setDragDepth] = useState(0);

  return (
    <div
      className="drop-zone"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDragDepth((depth) => depth + 1);
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={() => {
        setDragDepth((depth) => Math.max(0, depth - 1));
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragDepth(0);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      {children}
      {dragDepth > 0 && (
        <div className="drop-overlay" aria-hidden="true">
          Drop a .csv or .json trajectory file
        </div>
      )}
    </div>
  );
}
