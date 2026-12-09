import { bingoAvatars } from '../../../shared/memes';

export function BingoAvatar({ id, name }: { id?: string; name: string }) {
  const avatar = bingoAvatars.find(item => item.id === id);
  return avatar
    ? <img className="bingo-avatar-mini" src={avatar.src} alt={`Avatar của ${name}`} />
    : <span className="bingo-avatar-mini" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>;
}

export function BingoAvatarPicker({ value, disabled, onChange }: {
  value?: string; disabled?: boolean; onChange: (id: string) => void;
}) {
  return <fieldset className="bingo-avatar-picker" disabled={disabled}>
    <legend>Avatar của bạn</legend>
    <div>{bingoAvatars.map(avatar => <button key={avatar.id} type="button"
      aria-label={avatar.label} aria-pressed={avatar.id === value} onClick={() => onChange(avatar.id)}>
      <img src={avatar.src} alt="" loading="lazy" />
    </button>)}</div>
  </fieldset>;
}
