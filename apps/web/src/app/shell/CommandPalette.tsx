import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog as AriaDialog, Modal, ModalOverlay } from 'react-aria-components';
import { useRouter } from '../../lib/router';
import { useCan } from '../context';

interface Command {
  id: string;
  label: string;
  hint: string;
  path: string;
  keywords?: string;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate } = useRouter();
  const can = useCan();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const commands = useMemo<Command[]>(() => {
    const all: Array<Command & { allowed?: boolean }> = [
      { id: 'new-test', label: 'New test', hint: 'Pick a target, requests and a preset', path: '/plans/new', keywords: 'create plan run load', allowed: can('editTestPlans') },
      { id: 'overview', label: 'Overview', hint: 'Readiness of every target', path: '/dashboard', keywords: 'home dashboard' },
      { id: 'targets', label: 'Targets', hint: 'Endpoints you are authorized to test', path: '/targets', allowed: can('manageTargets') },
      { id: 'add-target', label: 'Add a target', hint: 'Register and authorize an endpoint', path: '/targets?add=1', allowed: can('manageTargets') },
      { id: 'plans', label: 'Plans', hint: 'Saved request sequences and load settings', path: '/plans', allowed: can('viewProject') },
      { id: 'schedules', label: 'Schedules', hint: 'Plans that run on a timetable', path: '/plans?view=schedules', allowed: can('viewProject') },
      { id: 'runs', label: 'Runs', hint: 'Live and finished test runs', path: '/runs', keywords: 'monitor live' },
      { id: 'reports', label: 'Reports', hint: 'Scored readiness reports', path: '/reports' },
      { id: 'compare', label: 'Compare two runs', hint: 'See what changed between runs', path: '/reports?view=compare' },
      { id: 'trends', label: 'Trends', hint: 'Score, latency and errors over time', path: '/reports?view=trends', keywords: 'history' },
      { id: 'settings', label: 'Settings', hint: 'Account and preferences', path: '/settings' },
      { id: 'team', label: 'Team', hint: 'Members, invitations and access requests', path: '/settings?section=team', keywords: 'organization members invite' },
      { id: 'policy', label: 'Readiness policy', hint: 'Pass and fail rules for a plan', path: '/settings?section=policy' },
      { id: 'safety', label: 'Safety and kill switch', hint: 'Halt all testing', path: '/settings?section=safety', keywords: 'emergency stop halt' },
    ];
    return all.filter(command => command.allowed !== false);
  }, [can]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter(command => `${command.label} ${command.hint} ${command.keywords ?? ''}`.toLowerCase().includes(needle));
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    navigate(command.path);
  };

  return (
    <ModalOverlay className="dialog-overlay palette-overlay" isOpen={open} isDismissable onOpenChange={isOpen => !isOpen && onClose()}>
      <Modal className="dialog palette">
        <AriaDialog className="palette__inner" aria-label="Jump to a page or action">
          <div className="palette__search">
            <Search size={18} aria-hidden="true" />
            <input
              ref={inputRef}
              autoFocus
              className="palette__input"
              placeholder="Jump to a page or action"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActive(index => Math.min(results.length - 1, index + 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActive(index => Math.max(0, index - 1));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  run(results[active]);
                }
              }}
            />
            <kbd aria-hidden="true">Esc</kbd>
          </div>
          <ul className="palette__list" id={listId} role="listbox" aria-label="Pages and actions">
            {results.length === 0 && <li className="palette__empty">Nothing matches “{query}”.</li>}
            {results.map((command, index) => (
              <li
                key={command.id}
                id={`${listId}-${command.id}`}
                role="option"
                aria-selected={index === active}
                className={`palette__item${index === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(command)}
              >
                <strong>{command.label}</strong>
                <span>{command.hint}</span>
              </li>
            ))}
          </ul>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
