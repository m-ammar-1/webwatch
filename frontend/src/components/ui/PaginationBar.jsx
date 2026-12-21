import { ChevronLeft, ChevronRight } from 'lucide-react';
import Button from './Button';

export default function PaginationBar({ page, totalPages, total, limit, onPageChange }) {
  if (!total || totalPages <= 1) {
    return total > 0 ? (
      <div className="px-5 py-3 border-t border-cloud text-xs font-mono text-ink-muted">
        Showing {total} {total === 1 ? 'record' : 'records'}
      </div>
    ) : null;
  }

  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="px-5 py-3 border-t border-cloud flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-ink-secondary">
      <span>
        Showing {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </Button>
        <span className="px-2 text-ink font-medium">
          {page} / {totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
