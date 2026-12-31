import { useSettings } from "../settings";
import { PersonName } from "../components/Avatar";
import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { api, errorMessage, upload } from "../api";
import { askConfirm, type ConfirmOptions } from "../confirm";
import { documentsChanged, expiryText } from "../documentAlerts";
import { EmptyLeaf } from "../components/EmptyLeaf";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { swipeBtn } from "../listSwipe";
import { Banner, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle, Skeleton } from "../components/ui";
import { maskAmounts, formatDateLong, formatDateTime, money, paiseToInput } from "../format";
import { useLoad } from "../useLoad";

type DocFile = { id: string; version: number; name: string; type: string; size: number; uploadedByName: string; uploadedAt: string };
type DocEvent = { actorName: string; action: string; detail: string; at: string };
type Doc = {
  id: string;
  title: string;
  type: string;
  typeName: string;
  party: string;
  signedOn: string | null;
  expiresOn: string | null;
  daysLeft: number | null;
  amountCents: number | null;
  note: string;
  locked: boolean;
  archivedAt: string | null;
  archivedByName: string | null;
  createdByName: string;
  createdAt: string;
  files: DocFile[];
  history: DocEvent[];
};
type DocPage = { today: string; expiryWindowDays: number; types: { id: string; name: string }[]; documents: Doc[] };

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const ALLOWED = new Set(ACCEPT.split(","));
const MAX_BYTES = 25 * 1024 * 1024;

const ACTION_LABELS: Record<string, string> = {
  created: "Added",
  updated: "Edited",
  version: "New version",
  opened: "Opened",
  downloaded: "Downloaded",
  locked: "Locked",
  archived: "Archived",
  restored: "Restored",
};

function fileProblem(file: File | null | undefined): string {
  if (!file) return "Choose a file.";
  if (!ALLOWED.has(file.type)) return "Use a PDF, JPG, PNG, WEBP, or Word document.";
  if (file.size > MAX_BYTES) return "Documents must be 25 MB or smaller.";
  return "";
}

function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileHref(doc: Doc, file: DocFile, download = false): string {
  return `/api/documents/${doc.id}/files/${file.id}${download ? "?download=1" : ""}`;
}

function soon(doc: Doc, windowDays: number): boolean {
  return !doc.archivedAt && doc.daysLeft != null && doc.daysLeft <= windowDays;
}

export function Documents() {
  const { data, error, loading, reload } = useLoad(() => api<DocPage>("/api/documents"));
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [docType, setDocType] = useState("agreement");
  const [party, setParty] = useState("");
  const [signedOn, setSignedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailError, setDetailError] = useState("");
  useTitle("Documents · My Pocket");

  const docs = data?.documents ?? [];
  const { reminderDays: windowDays } = useSettings();
  const active = docs.filter((doc) => !doc.archivedAt);
  const archivedCount = docs.length - active.length;
  const expiringCount = active.filter((doc) => soon(doc, windowDays)).length;
  const detail = detailId ? docs.find((doc) => doc.id === detailId) ?? null : null;
  const editing = editingId ? docs.find((doc) => doc.id === editingId) ?? null : null;
  const latest = detail?.files[0] ?? null;

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return docs
      .filter((doc) => (showArchived ? Boolean(doc.archivedAt) : !doc.archivedAt))
      .filter((doc) => filter === "all" || (filter === "expiring" ? soon(doc, windowDays) : doc.type === filter))
      .filter((doc) => !needle || `${doc.title} ${doc.party} ${doc.note} ${doc.typeName}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const aSoon = soon(a, windowDays);
        const bSoon = soon(b, windowDays);
        if (aSoon !== bSoon) return aSoon ? -1 : 1;
        if (aSoon && bSoon) return (a.daysLeft ?? 0) - (b.daysLeft ?? 0);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [docs, showArchived, filter, query, windowDays]);

  const usedTypes = useMemo(() => (data?.types ?? []).filter((type) => active.some((doc) => doc.type === type.id)), [data?.types, active]);

  useEffect(() => {
    const focus = searchParams.get("focus");
    if (!focus || !data) return;
    setSearchParams((params) => {
      params.delete("focus");
      return params;
    }, { replace: true });
    const target = data.documents.find((doc) => doc.id === focus);
    if (!target) return;
    setShowArchived(Boolean(target.archivedAt));
    setDetailId(target.id);
  }, [searchParams, setSearchParams, data]);

  function resetForm() {
    setFormOpen(false);
    setEditingId(null);
    setTitle("");
    setDocType("agreement");
    setParty("");
    setSignedOn("");
    setExpiresOn("");
    setAmount("");
    setNote("");
    setFile(null);
    setFileKey((key) => key + 1);
    setFormError("");
  }

  function beginAdd() {
    resetForm();
    setDetailId(null);
    setFormOpen(true);
  }

  function beginEdit(doc: Doc) {
    if (doc.locked || doc.archivedAt) return;
    resetForm();
    setDetailId(null);
    setEditingId(doc.id);
    setTitle(doc.title);
    setDocType(doc.type);
    setParty(doc.party);
    setSignedOn(doc.signedOn ?? "");
    setExpiresOn(doc.expiresOn ?? "");
    setAmount(doc.amountCents != null ? paiseToInput(doc.amountCents) : "");
    setNote(doc.note);
    setFormOpen(true);
  }

  async function changed() {
    await reload({ silent: true });
    documentsChanged();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const fields = { title, type: docType, party, signedOn, expiresOn, amount, note };
    if (!editingId) {
      const problem = fileProblem(file);
      if (problem) {
        setFormError(problem);
        return;
      }
    }
    setSaving(true);
    setFormError("");
    try {
      if (editingId) {
        await api(`/api/documents/${editingId}`, { method: "PATCH", body: JSON.stringify(fields) });
        const id = editingId;
        resetForm();
        await changed();
        setDetailId(id);
      } else {
        const created = await upload<{ id: string }>("/api/documents", file as File, fields);
        resetForm();
        setShowArchived(false);
        await changed();
        setDetailId(created.id);
      }
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that document."));
    } finally {
      setSaving(false);
    }
  }

  async function act(doc: Doc, path: string, ask: ConfirmOptions | null, failText: string) {
    if (ask && !(await askConfirm(ask))) return;
    setBusy(true);
    setDetailError("");
    try {
      await api(`/api/documents/${doc.id}/${path}`, { method: "POST", body: "{}" });
      await changed();
    } catch (err) {
      setDetailError(errorMessage(err, failText));
    } finally {
      setBusy(false);
    }
  }

  async function addVersion(doc: Doc, picked: File) {
    const problem = fileProblem(picked);
    if (problem) {
      setDetailError(problem);
      return;
    }
    setBusy(true);
    setDetailError("");
    try {
      await upload(`/api/documents/${doc.id}/files`, picked);
      await changed();
    } catch (err) {
      setDetailError(errorMessage(err, "Could not upload that version."));
    } finally {
      setBusy(false);
    }
  }

  function dropFile(event: DragEvent<HTMLFormElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.currentTarget.classList.remove("dragging");
    const picked = event.dataTransfer.files?.[0];
    const problem = fileProblem(picked);
    if (problem) setFormError(problem);
    else setFile(picked);
  }

  const lede = data
    ? `${active.length} ${active.length === 1 ? "document" : "documents"}${expiringCount ? ` · ${expiringCount} expiring soon` : ""}. Everyone who signs in to My Pocket can see them.`
    : "Property papers, IDs, insurance, warranties and other papers.";

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Documents"
        lede={lede}
        action={
          <Button tone="primary" className="btn-icon" onClick={beginAdd} disabled={formOpen && !editingId} aria-label="New document" title="New document">
            <Icon name="plus" />
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {loading && !data ? <Skeleton label="Loading documents…" /> : null}

      {data && docs.length > 0 ? (
        <div className="doc-tools">
          <input className="doc-search" type="search" placeholder="Search title, party or note" aria-label="Search documents" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="doc-filters" role="group" aria-label="Filter documents">
            <button type="button" className={filter === "all" ? "on" : undefined} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All
            </button>
            {expiringCount > 0 && !showArchived ? (
              <button type="button" className={filter === "expiring" ? "on warn" : "warn"} aria-pressed={filter === "expiring"} onClick={() => setFilter("expiring")}>
                Expiring · {expiringCount}
              </button>
            ) : null}
            {usedTypes.map((type) => (
              <button key={type.id} type="button" className={filter === type.id ? "on" : undefined} aria-pressed={filter === type.id} onClick={() => setFilter(type.id)}>
                {type.name}
              </button>
            ))}
            {archivedCount > 0 || showArchived ? (
              <button
                type="button"
                className={showArchived ? "on" : undefined}
                aria-pressed={showArchived}
                onClick={() => {
                  setShowArchived((value) => !value);
                  setFilter("all");
                }}
              >
                <Icon name="archive" /> Archived · {archivedCount}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {data && shown.length === 0 ? (
        <EmptyLeaf>
          {docs.length === 0 ? "No documents yet. Tap + to upload a property paper, ID, policy or warranty." : showArchived ? "Nothing archived." : "No documents match."}
        </EmptyLeaf>
      ) : null}

      {shown.length > 0 ? (
        <PeekList swipe>
          {shown.map((doc) => {
            const warn = soon(doc, windowDays);
            return (
              <PeekRow
                key={doc.id}
                lead={<Icon name="document" />}
                title={
                  <>
                    {doc.title}
                    {doc.locked ? <span className="doc-mini" aria-label="Locked"><Icon name="lock" /></span> : null}
                  </>
                }
                meta={[doc.typeName, doc.party ? `with ${doc.party}` : "", doc.files[0] ? `v${doc.files[0].version}` : ""].filter(Boolean).join(" · ")}
                value={
                  warn && doc.daysLeft != null ? (
                    <span className={doc.daysLeft < 0 ? "doc-expiry expired" : "doc-expiry"}>{expiryText(doc.daysLeft)}</span>
                  ) : doc.expiresOn ? (
                    <small className="doc-date">Until {formatDateLong(doc.expiresOn)}</small>
                  ) : doc.signedOn ? (
                    <small className="doc-date">Issued {formatDateLong(doc.signedOn)}</small>
                  ) : undefined
                }
                onOpen={() => {
                  setDetailError("");
                  setHistoryOpen(false);
                  setDetailId(doc.id);
                }}
                swipeId={`doc-${doc.id}`}
                swipeStart={doc.archivedAt ? [swipeBtn("open", "Restore", "refresh", "open", () => void act(doc, "restore", null, "Could not restore that document."))] : doc.locked ? [] : [swipeBtn("lock", "Lock", "lock", "lock", () => void act(doc, "lock", { title: "Lock document", message: "Lock this document? Its details and files cannot be changed after that.", confirmLabel: "Lock document", danger: true }, "Could not lock that document."))]}
                swipeEnd={doc.archivedAt || doc.locked ? [] : [swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(doc))]}
              />
            );
          })}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.title ?? "Document"} dialog wide onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet doc-detail">
            {detail.archivedAt ? (
              <p className="doc-banner">
                <Icon name="archive" /> <span>Archived by {detail.archivedByName ? <PersonName name={detail.archivedByName} /> : "someone"} on {formatDateTime(detail.archivedAt)}.</span>
              </p>
            ) : soon(detail, windowDays) && detail.daysLeft != null ? (
              <p className={detail.daysLeft < 0 ? "doc-banner expired" : "doc-banner warn"}>
                <Icon name="calendar" /> {expiryText(detail.daysLeft)}
              </p>
            ) : null}
            {latest && latest.type.startsWith("image/") ? (
              <a className="detail-receipt" href={fileHref(detail, latest)} target="_blank" rel="noreferrer">
                <img src={fileHref(detail, latest)} alt={latest.name} />
              </a>
            ) : null}
            {latest ? (
              <div className="doc-open-row">
                <a className="btn primary doc-open" href={fileHref(detail, latest)} target="_blank" rel="noreferrer">
                  <Icon name="document" /> Open
                </a>
                <a className="btn ghost doc-open" href={fileHref(detail, latest, true)}>
                  <Icon name="download" /> Download
                </a>
                <small>
                  {latest.name} · {sizeText(latest.size)}
                </small>
              </div>
            ) : null}
            <DetailList
              rows={[
                { label: "Type", value: detail.typeName },
                { label: "With", value: detail.party || "—" },
                { label: "Issued", value: detail.signedOn ? formatDateLong(detail.signedOn) : "—" },
                { label: "Expires", value: detail.expiresOn ? formatDateLong(detail.expiresOn) : "No expiry" },
                ...(detail.amountCents != null ? [{ label: "Amount", value: money(detail.amountCents) }] : []),
                { label: "Note", value: detail.note || "—" },
                { label: "Added by", value: <><PersonName name={detail.createdByName} /> · {formatDateTime(detail.createdAt)}</> },
                { label: "Lock", value: detail.locked ? "Locked" : "Open" },
              ]}
            />
            {detailError ? <Banner tone="error">{detailError}</Banner> : null}
            <div className="detail-actions">
              <button
                className={historyOpen ? "icon-btn active" : "icon-btn"}
                type="button"
                aria-label="History"
                title="History"
                aria-pressed={historyOpen}
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <Icon name="history" />
              </button>
              {detail.archivedAt ? (
                <button className="icon-btn" type="button" aria-label="Restore" title="Restore" disabled={busy} onClick={() => void act(detail, "restore", null, "Could not restore that document.")}>
                  <Icon name="refresh" />
                </button>
              ) : (
                <>
                  {!detail.locked ? (
                    <label className={busy ? "icon-btn disabled" : "icon-btn"} title="Upload a new version">
                      <Icon name="upload" />
                      <input
                        className="sr-only"
                        type="file"
                        accept={ACCEPT}
                        aria-label="Upload a new version"
                        disabled={busy}
                        onChange={(event) => {
                          const picked = event.target.files?.[0];
                          event.target.value = "";
                          if (picked) void addVersion(detail, picked);
                        }}
                      />
                    </label>
                  ) : null}
                  {detail.locked ? (
                    <span className="icon-btn lock-locked" title="Locked" aria-label="Locked">
                      <Icon name="lock" />
                    </span>
                  ) : (
                    <>
                      <button
                        className="icon-btn lock-open"
                        type="button"
                        aria-label="Lock"
                        title="Lock"
                        disabled={busy}
                        onClick={() => void act(detail, "lock", { title: "Lock document", message: "Lock this document? Its details and files cannot be changed after that.", confirmLabel: "Lock document", danger: true }, "Could not lock that document.")}
                      >
                        <Icon name="unlock" />
                      </button>
                      <button className="icon-btn" type="button" aria-label={`Edit ${detail.title}`} title="Edit" onClick={() => beginEdit(detail)}>
                        <Icon name="pencil" />
                      </button>
                    </>
                  )}
                  <button
                    className="icon-btn danger"
                    type="button"
                    aria-label="Archive"
                    title="Archive"
                    disabled={busy}
                    onClick={() => void act(detail, "archive", { title: "Archive document", message: `Archive “${detail.title}”? You can restore it later from Archived.`, confirmLabel: "Archive" }, "Could not archive that document.")}
                  >
                    <Icon name="archive" />
                  </button>
                </>
              )}
            </div>
            {detail.files.length > 1 ? (
              <section className="doc-versions" aria-label="Versions">
                <h3>Versions</h3>
                <ol>
                  {detail.files.map((version) => (
                    <li key={version.id}>
                      <span>
                        <b>v{version.version}</b> {version.name}
                        <small>
                          <PersonName name={version.uploadedByName} /> · {formatDateTime(version.uploadedAt)} · {sizeText(version.size)}
                        </small>
                      </span>
                      <a className="icon-btn" href={fileHref(detail, version)} target="_blank" rel="noreferrer" aria-label={`Open version ${version.version}`} title="Open">
                        <Icon name="document" />
                      </a>
                      <a className="icon-btn" href={fileHref(detail, version, true)} aria-label={`Download version ${version.version}`} title="Download">
                        <Icon name="download" />
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {historyOpen ? (
              <div className="site-history">
                <b className="entry-menu-heading">History</b>
                <ol className="entry-menu-log">
                  {detail.history.length === 0 ? <li>No history yet.</li> : null}
                  {detail.history.map((row, index) => (
                    <li key={`${row.at}-${index}`}>
                      <span>
                        {ACTION_LABELS[row.action] ?? row.action} by <PersonName name={row.actorName} />
                      </span>
                      <time>{formatDateTime(row.at)}</time>
                      {row.detail ? <p>{maskAmounts(row.detail)}</p> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={formOpen} title={editing ? "Edit document" : "New document"} onClose={resetForm}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form
          className="form-grid sheet-stack receipt-drop"
          onSubmit={(event) => void onSubmit(event)}
          onDragOver={(event) => {
            if (editingId || !event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.currentTarget.classList.add("dragging");
          }}
          onDragLeave={(event) => event.currentTarget.classList.remove("dragging")}
          onDrop={(event) => {
            if (!editingId) dropFile(event);
          }}
        >
          {!editingId ? (
            <Field label="File" wide>
              <span className="doc-file-pick">
                <label className="btn ghost">
                  <Icon name="upload" /> {file ? "Change file" : "Choose file"}
                  <input
                    key={fileKey}
                    className="sr-only"
                    type="file"
                    accept={ACCEPT}
                    onChange={(event) => {
                      const picked = event.target.files?.[0] ?? null;
                      const problem = picked ? fileProblem(picked) : "";
                      setFormError(problem);
                      setFile(problem ? null : picked);
                      if (picked && !title) setTitle(picked.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120));
                    }}
                  />
                </label>
                <small>{file ? `${file.name} · ${sizeText(file.size)}` : "PDF, photo or Word file, up to 25 MB."}</small>
              </span>
            </Field>
          ) : null}
          <Field label="Title" wide>
            <input required minLength={2} maxLength={120} placeholder="House sale deed" value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="Type">
            <select value={docType} onChange={(event) => setDocType(event.target.value)}>
              {(data?.types ?? []).map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="With (optional)">
            <input maxLength={120} placeholder="Bank, insurer, landlord, shop…" value={party} onChange={(event) => setParty(event.target.value)} />
          </Field>
          <Field label="Issued on (optional)">
            <IndianDateInput label="Issued on" value={signedOn} onChange={setSignedOn} />
          </Field>
          <Field label="Expires / renews (optional)">
            <IndianDateInput label="Expires on" value={expiresOn} onChange={setExpiresOn} />
          </Field>
          <Field label="Amount (optional)">
            <RupeeInput className="" aria-label="Amount in rupees" value={amount} onChange={setAmount} />
          </Field>
          <Field label="Note" wide>
            <input maxLength={400} placeholder="Optional" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <SheetActions saving={saving} onCancel={resetForm} actionLabel={editing ? "Save changes" : "Upload document"} actionIcon={editing ? "check" : "upload"} />
        </form>
      </BottomSheet>
    </div>
  );
}
