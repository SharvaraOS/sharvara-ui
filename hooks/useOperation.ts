// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { useEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';
import { useSSE } from '@/hooks/useSSE';
import { notifyChanged } from '@/lib/events';
import { operationText } from '@/lib/operations';
import { OperationLogEvent, OperationProgressEvent, OperationStatusEvent } from '@/lib/types';

const MAX_LOG_LINES = 100;

export interface OperationView {
  status: OperationStatusEvent | null;
  progress: OperationProgressEvent | null;
  logLines: string[];
  connected: boolean;
  isDone: boolean;
  succeeded: boolean;
  failed: boolean;
  /** Milliseconds since it was first seen here, frozen once it is done. */
  elapsedMs: number;
  /** The line to show: how far it is, or why it failed. */
  label: string;
}

/**
 * Follows one sharvara-op-* unit (GET /api/v1/operations/{unit}/stream): its status, its own progress report (a PROGRESS
 * line, see internal/opprogress) and its log lines. The operation's progress card and the task list both use it.
 */
export function useOperation(unitName: string, onDone?: (status: OperationStatusEvent) => void): OperationView {
  const [status, setStatus] = useState<OperationStatusEvent | null>(null);
  const [progress, setProgress] = useState<OperationProgressEvent | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  // Once it has ended the stream is closed for good: the browser would reconnect by itself (and the server replays the whole journal).
  const [ended, setEnded] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const { connected } = useSSE(
    `/api/v1/operations/${unitName}/stream`,
    {
      status: (data) => {
        const ev = data as OperationStatusEvent;
        setStatus(ev);
        if (ev.done) {
          setEnded(true);
          setFinishedAt((t) => t ?? Date.now());
          notifyChanged(); // the operation changed the state of the storage: refresh the status cards
          onDoneRef.current?.(ev);
        }
      },
      progress: (data) => setProgress(data as OperationProgressEvent),
      log: (data) => {
        const ev = data as OperationLogEvent;
        setLogLines((lines) => {
          const next = [...lines, ev.line];
          return next.length > MAX_LOG_LINES ? next.slice(next.length - MAX_LOG_LINES) : next;
        });
      },
    },
    { enabled: Boolean(unitName) && !ended },
  );

  const isDone = status?.done ?? false;
  const succeeded = isDone && status?.result === 'success';
  const failed = isDone && !succeeded;

  useEffect(() => {
    if (isDone) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isDone]);

  const latestLine = logLines[logLines.length - 1];
  // The reason it failed is the program's own message, not systemd's lines about the unit ("Failed to start …", "Main process exited …").
  const own = logLines.filter((l) => !/^(sharvara-op-|Failed to start|Starting |Started |Finished |Stopped )/.test(l));
  const reason = failed ? ([...own].reverse().find((l) => /^FOUT|^ERROR|mislukt|fout|failed|error/i.test(l)) ?? own[own.length - 1] ?? latestLine) : undefined;
  const label = isDone
    ? succeeded
      ? t('Completed')
      : reason
        ? operationText(reason)
        : t('Ended ({state})', { state: status?.result || status?.active_state || t('unknown') })
    : operationText(progress?.label || latestLine || t('Working…'));

  // The real start (from systemd) when it is known, so a page opened halfway shows how long it has really been running.
  const from = status?.started_at ? status.started_at * 1000 : started;
  return { status, progress, logLines, connected, isDone, succeeded, failed, elapsedMs: (finishedAt ?? now) - from, label };
}
