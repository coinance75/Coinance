import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

export interface VirtualListProps<T> {
  items: readonly T[];
  itemHeight: number;
  height: number;
  overscan?: number;
  className?: string;
  getKey?: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
  emptyState?: ReactNode;
}

interface WindowRange {
  start: number;
  end: number;
}

function computeRange(
  scrollTop: number,
  height: number,
  itemHeight: number,
  totalItems: number,
  overscan: number,
): WindowRange {
  if (totalItems <= 0 || itemHeight <= 0 || height <= 0) {
    return { start: 0, end: 0 };
  }
  const visibleCount = Math.ceil(height / itemHeight);
  const rawStart = Math.floor(scrollTop / itemHeight) - overscan;
  const start = Math.max(0, rawStart);
  const end = Math.min(totalItems, start + visibleCount + overscan * 2);
  return { start, end };
}

function VirtualListInner<T>({
  items,
  itemHeight,
  height,
  overscan = 5,
  className,
  getKey,
  renderItem,
  emptyState,
}: VirtualListProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const totalItems = items.length;

  const [range, setRange] = useState<WindowRange>(() =>
    computeRange(0, height, itemHeight, totalItems, overscan),
  );

  const syncRangeFromScroll = useCallback(() => {
    const el = scrollRef.current;
    const scrollTop = el ? el.scrollTop : 0;
    const next = computeRange(scrollTop, height, itemHeight, totalItems, overscan);
    setRange((prev) =>
      prev.start === next.start && prev.end === next.end ? prev : next,
    );
  }, [height, itemHeight, totalItems, overscan]);

  useEffect(() => {
    syncRangeFromScroll();
  }, [syncRangeFromScroll]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      syncRangeFromScroll();
    });
  }, [syncRangeFromScroll]);

  if (totalItems === 0 && emptyState) {
    return (
      <div
        style={{ height, contain: 'layout paint' }}
        className={`overflow-hidden ${className ?? ''}`}
      >
        {emptyState}
      </div>
    );
  }

  const totalHeight = totalItems * itemHeight;
  const start = Math.min(range.start, totalItems);
  const end = Math.min(range.end, totalItems);

  const visibleRows: ReactNode[] = [];
  for (let i = start; i < end; i++) {
    const item = items[i];
    const key = getKey ? getKey(item, i) : i;
    visibleRows.push(
      <div
        key={key}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: itemHeight,
          transform: `translate3d(0, ${i * itemHeight}px, 0)`,
          contain: 'layout paint',
          willChange: 'transform',
        }}
      >
        {renderItem(item, i)}
      </div>,
    );
  }

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      style={{ height, contain: 'layout paint' }}
      className={`thin-scroll relative overflow-y-auto ${className ?? ''}`}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: totalHeight,
          contain: 'layout paint',
        }}
      >
        {visibleRows}
      </div>
    </div>
  );
}

/**
 * Generic high-FPS virtualized list positioning visible rows via GPU
 * `translate3d` and CSS `contain: layout paint`.
 */
export const VirtualList = memo(VirtualListInner) as <T>(
  props: VirtualListProps<T>,
) => ReactElement | null;
