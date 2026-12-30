import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorMessage, upload } from "../api";
import { PhotoCropper } from "./PhotoCropper";
import { useAuth } from "../auth";
import { openPhoto } from "../shrinkImage";
import { Button, Icon } from "./ui";

type Person = { id: string; name: string; avatar?: string | null };
type Directory = { byId: Map<string, string>; byName: Map<string, string> };

const PeopleContext = createContext<Directory>({ byId: new Map(), byName: new Map() });

export function avatarUrl(userId: string, avatar: string): string {
  return `/api/avatars/${encodeURIComponent(userId)}?v=${encodeURIComponent(avatar)}`;
}

/** Loads everyone's profile photos once for the whole app. */
export function PeopleProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    let live = true;
    api<{ partners: Person[] }>("/api/partners")
      .then((data) => {
        if (live) setPeople(data.partners);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo<Directory>(() => {
    const list = people.map((person) => (person.id === user?.id ? user : person));
    if (user && !list.some((person) => person.id === user.id)) list.push(user);
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    const seen = new Set<string>();
    for (const person of list) {
      const url = person.avatar ? avatarUrl(person.id, person.avatar) : null;
      if (url) byId.set(person.id, url);
      // Two people with the same name cannot be told apart by name alone.
      if (seen.has(person.name)) byName.delete(person.name);
      else if (url) byName.set(person.name, url);
      seen.add(person.name);
    }
    return { byId, byName };
  }, [people, user]);

  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

function usePhoto(name?: string | null, id?: string | null): string | null {
  const { byId, byName } = useContext(PeopleContext);
  if (id) return byId.get(id) ?? null;
  return name ? (byName.get(name) ?? null) : null;
}

function Photo({ src, className, fallback = null }: { src: string; className: string; fallback?: ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === src) return <>{fallback}</>;
  return <img className={className} src={src} alt="" decoding="async" onError={() => setBroken(src)} />;
}

export function Avatar({ userId, avatar, fallback, className }: { userId: string; avatar?: string | null; fallback: ReactNode; className?: string }) {
  if (!avatar) return <>{fallback}</>;
  return <Photo src={avatarUrl(userId, avatar)} className={className ? `avatar ${className}` : "avatar"} fallback={fallback} />;
}

/** Just the photo of a person, or the fallback when they have none. */
export function PersonPhoto({ name, id, fallback = null, className = "person-photo" }: { name?: string | null; id?: string | null; fallback?: ReactNode; className?: string }) {
  const src = usePhoto(name, id);
  return src ? <Photo src={src} className={className} fallback={fallback} /> : <>{fallback}</>;
}

export function joinMeta(parts: (string | null | undefined)[]): string {
  return parts.map((part) => part?.trim()).filter(Boolean).join(" · ");
}

/** A person's name with their profile photo in front of it. */
export function PersonName({ name, id }: { name: string | null | undefined; id?: string | null }) {
  const src = usePhoto(name, id);
  if (!name) return null;
  if (!src) return <>{name}</>;
  return (
    <bdi className="person-name">
      <Photo src={src} className="person-photo" />
      {name}
    </bdi>
  );
}

/** Shows the chosen person's photo inside a select. */
export function PersonPick({ name, id, children }: { name?: string | null; id?: string | null; children: ReactNode }) {
  const src = usePhoto(name, id);
  return (
    <div className={src ? "person-pick has-photo" : "person-pick"}>
      {src ? <Photo src={src} className="person-pick-photo" /> : null}
      {children}
    </div>
  );
}

export function ProfilePhoto({ onCrop, onCropped }: { onCrop?: () => void; onCropped?: () => void }) {
  const [cropping, setCropping] = useState<ImageBitmap | null>(null);
  useEffect(() => () => cropping?.close(), [cropping]);
  const { user, setAvatar } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;

  async function save(action: () => Promise<{ avatar: string | null }>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      setAvatar((await action()).avatar);
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      const bitmap = await openPhoto(file);
      onCrop?.();
      setCropping(bitmap);
    } catch (err) {
      setError(errorMessage(err, "Could not open the photo."));
    }
  }

  return (
    <div className="profile-photo">
      <button type="button" className="profile-photo-pick" aria-label={user.avatar ? "Change profile photo" : "Upload profile photo"} disabled={busy} onClick={() => input.current?.click()}>
        <Avatar userId={user.id} avatar={user.avatar} fallback={<Icon name="person" />} />
      </button>
      <div className="profile-photo-actions">
        <Button size="small" disabled={busy} onClick={() => input.current?.click()}>
          <Icon name="camera" /> {busy ? "Saving…" : user.avatar ? "Change photo" : "Upload photo"}
        </Button>
        {user.avatar ? (
          <Button size="small" disabled={busy} onClick={() => void save(() => api<{ avatar: null }>("/api/profile/photo", { method: "DELETE" }), "Could not remove the photo.")}>
            Remove
          </Button>
        ) : null}
      </div>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {error ? (
        <p className="profile-photo-error" role="alert">
          {error}
        </p>
      ) : null}
      {cropping ? (
        <PhotoCropper
          bitmap={cropping}
          onCancel={() => setCropping(null)}
          onSave={async (file) => {
            const saved = await upload<{ avatar: string | null }>("/api/profile/photo", file);
            setAvatar(saved.avatar);
            setCropping(null);
            onCropped?.();
          }}
        />
      ) : null}
    </div>
  );
}
