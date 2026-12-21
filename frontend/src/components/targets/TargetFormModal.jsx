import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import Button from '../ui/Button';
import { getErrorMessage } from '../../services/api';

/**
 * Reusable modal for creating or editing a monitored website/API target.
 * Displays real backend validation & SSRF errors clearly.
 */
export default function TargetFormModal({ open, initialTarget = null, onSubmit, onClose }) {
  const isEdit = Boolean(initialTarget);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [publicSlug, setPublicSlug] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialTarget?.name || '');
    setUrl(initialTarget?.url || '');
    setDescription(initialTarget?.description || '');
    setIsPublic(Boolean(initialTarget?.isPublic));
    setPublicSlug(initialTarget?.publicSlug || '');
    setError('');
  }, [open, initialTarget]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    const trimmedSlug = publicSlug.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError('Target name must be at least 2 characters.');
      return;
    }

    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('URL must start with http:// or https://');
      return;
    }

    if (trimmedSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedSlug)) {
      setError('Public slug may only contain lowercase letters, numbers, and hyphens.');
      return;
    }

    const payload = {
      name: trimmedName,
      url: trimmedUrl,
      description: description.trim() || undefined,
      isPublic,
    };

    if (isEdit) {
      payload.description = description.trim() || null;
      payload.publicSlug = trimmedSlug ? trimmedSlug : null;
    } else if (trimmedSlug) {
      payload.publicSlug = trimmedSlug;
    }

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save monitoring target.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-mist rounded-2xl max-w-lg w-full p-6 shadow-stage space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-cloud pb-4">
          <div>
            <h2 className="font-heading text-lg uppercase tracking-tight text-ink">
              {isEdit ? 'Edit Target' : 'Add Monitoring Target'}
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              Monitored automatically every 5 minutes with SSRF-protected HTTP checks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-ink-muted hover:text-ink transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block font-mono text-xs font-medium uppercase tracking-wider text-ink-secondary">
              Target Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Portfolio"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-mist text-sm text-ink placeholder-ink-muted focus:bg-white focus:outline-none focus:border-sage"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-mono text-xs font-medium uppercase tracking-wider text-ink-secondary">
              Target URL (HTTP / HTTPS) *
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-mist font-mono text-sm text-ink placeholder-ink-muted focus:bg-white focus:outline-none focus:border-sage"
            />
            <p className="text-xs text-ink-muted">
              Public HTTP/HTTPS endpoints only. Localhost and private IP addresses are rejected.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block font-mono text-xs font-medium uppercase tracking-wider text-ink-secondary">
              Description (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note about this service or API..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-mist text-sm text-ink placeholder-ink-muted focus:bg-white focus:outline-none focus:border-sage resize-none"
            />
          </div>

          <div className="p-4 rounded-xl bg-canvas border border-mist space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-ink">Enable Public Status Page</div>
                <div className="text-xs text-ink-secondary">
                  Share availability publicly at /status/your-slug without exposing private data.
                </div>
              </div>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="w-4 h-4 accent-sage rounded cursor-pointer"
              />
            </label>

            {isPublic && (
              <div className="space-y-1 pt-2 border-t border-mist">
                <label className="block font-mono text-xs uppercase tracking-wider text-ink-secondary">
                  Custom Slug (Optional — auto-generated if empty)
                </label>
                <div className="flex items-center rounded-lg bg-white border border-mist overflow-hidden focus-within:border-sage">
                  <span className="px-3 py-2 bg-cloud text-ink-muted font-mono text-xs border-r border-mist">
                    /status/
                  </span>
                  <input
                    type="text"
                    value={publicSlug}
                    onChange={(e) => setPublicSlug(e.target.value.toLowerCase())}
                    placeholder="my-portfolio"
                    className="flex-1 px-3 py-2 font-mono text-xs text-ink focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-cloud">
            <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              {isEdit ? 'Save Changes' : 'Add Target'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
