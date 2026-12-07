import { Icon } from '../components/Icon'

/** "AP" from "Ana Popescu". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

/**
 * Who a conversation is with: their photo (a short-lived link) or their initials; a group's mark;
 * a pencil for notes to self. The online dot only where the row says "online" in words too.
 */
export function ChatAvatar({
  name,
  url,
  size = 40,
  group = false,
  self = false,
  online = false,
}: {
  name: string
  url?: string
  size?: number
  group?: boolean
  self?: boolean
  online?: boolean
}) {
  return (
    <span aria-hidden="true" className="relative flex-none" style={{ width: size, height: size }}>
      {url ? (
        <img
          src={url}
          alt=""
          className="size-full rounded-full object-cover"
          style={{ width: size, height: size }}
        />
      ) : (
        <span
          className={`grid size-full place-items-center rounded-full font-medium ${
            self
              ? 'bg-tertiary-container text-on-tertiary-container'
              : group
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-surface-container-highest text-on-surface-variant'
          }`}
          style={{ fontSize: Math.round(size * 0.38) }}
        >
          {self ? (
            <Icon name="editSquare" size={Math.round(size * 0.5)} />
          ) : group ? (
            <Icon name="groups" size={Math.round(size * 0.55)} />
          ) : (
            initials(name)
          )}
        </span>
      )}
      {online && (
        <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-surface bg-live" />
      )}
    </span>
  )
}
