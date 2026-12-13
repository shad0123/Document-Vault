import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.77.0/+esm";

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const BUCKET = "documents";
const config = window.APP_CONFIG || {};
const configReady =
  typeof config.SUPABASE_URL === "string" &&
  typeof config.SUPABASE_PUBLISHABLE_KEY === "string" &&
  config.SUPABASE_URL.startsWith("https://") &&
  !config.SUPABASE_URL.includes("PASTE_") &&
  config.SUPABASE_PUBLISHABLE_KEY.length > 20 &&
  !config.SUPABASE_PUBLISHABLE_KEY.includes("PASTE_");

const supabase = configReady
  ? createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

const state = {
  user: null,
  authMode: "signin",
  folders: [],
  documents: [],
  currentFolder: null,
  currentDocuments: [],
  viewerDocument: null,
  viewerObjectUrl: null,
  deferredInstallPrompt: null,
  nameDialogResolver: null,
  confirmDialogResolver: null
};

const el = {};
[
  "brandButton", "installButton", "userChip", "signOutButton", "setupView",
  "authView", "appView", "homeView", "folderView", "signInTab", "signUpTab",
  "authForm", "emailInput", "passwordInput", "authMessage", "authSubmitButton",
  "resetPasswordButton", "folderCount", "documentCount", "storageUsed",
  "folderSearchInput", "createFolderButton", "emptyCreateFolderButton",
  "homeLoading", "folderEmptyState", "folderNoResults", "folderGrid",
  "backButton", "currentFolderName", "currentFolderMeta",
  "renameCurrentFolderButton", "deleteCurrentFolderButton", "uploadPanel",
  "fileInput", "chooseFilesButton", "uploadStatus", "documentSearchInput",
  "documentSortSelect", "documentsLoading", "documentEmptyState",
  "documentNoResults", "documentGrid", "nameDialog", "nameForm",
  "nameDialogTitle", "nameDialogDescription", "nameDialogLabel", "nameInput",
  "nameCancelButton", "nameSaveButton", "confirmDialog", "confirmForm",
  "confirmTitle", "confirmMessage", "confirmCancelButton",
  "confirmActionButton", "viewer", "viewerCloseButton", "viewerTitle",
  "viewerMeta", "viewerDownloadButton", "viewerFullscreenButton",
  "viewerBody", "viewerLoading", "toastRegion"
].forEach((id) => { el[id] = document.getElementById(id); });

function show(element, visible = true) {
  element.classList.toggle("hidden", !visible);
}

function toast(message, type = "info") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  el.toastRegion.append(item);
  window.setTimeout(() => item.remove(), 5200);
}

function setAuthMessage(message = "", type = "info") {
  el.authMessage.textContent = message;
  el.authMessage.className = `form-message ${type}`;
  show(el.authMessage, Boolean(message));
}

function friendlyError(error, fallback = "Something went wrong. Please try again.") {
  const message = error?.message || String(error || "");
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect.";
  if (/email not confirmed/i.test(message)) return "Please confirm your email first, then sign in.";
  if (/user already registered/i.test(message)) return "An account with this email already exists. Try signing in.";
  if (/password.*at least/i.test(message)) return "Password must be at least 6 characters.";
  if (/payload too large|file size|maximum.*size/i.test(message)) return "That file is larger than the 50 MB limit.";
  if (/bucket not found/i.test(message)) return "Storage bucket is missing. Check the Supabase setup in README.md.";
  if (/row-level security|permission denied|not authorized/i.test(message)) {
    return "Permission was denied. Check the Supabase security policies in README.md.";
  }
  if (/failed to fetch|network/i.test(message)) return "Network problem. Check your connection and try again.";
  return message || fallback;
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB"];
  let size = value / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && size >= 1024; i += 1) {
    size /= 1024;
    unit = units[i];
  }
  return `${size >= 10 ? size.toFixed(1) : size.toFixed(2)} ${unit}`;
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric", month: "short", year: "numeric"
  }).format(new Date(value));
}

function extensionOf(name = "") {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot + 1) : "";
}

function mimeForFile(file) {
  if (file.type) return file.type;
  const ext = extensionOf(file.name);
  const map = {
    html: "text/html", htm: "text/html", pdf: "application/pdf",
    txt: "text/plain", md: "text/markdown", csv: "text/csv",
    json: "application/json", xml: "application/xml",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
    mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime"
  };
  return map[ext] || "application/octet-stream";
}

function documentKind(doc) {
  const ext = extensionOf(doc.name);
  const mime = (doc.mime_type || "").toLowerCase();
  if (ext === "html" || ext === "htm" || mime === "text/html") return "html";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (
    mime.startsWith("text/") ||
    ["txt", "md", "csv", "json", "xml", "log"].includes(ext)
  ) return "text";
  return "file";
}

function safeFileName(name) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^\.+/, "")
    .slice(0, 140);
  return cleaned || "document";
}

function setBusy(button, busy, busyText) {
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
    delete button.dataset.originalText;
  }
}

function askName({
  title, description, label, value = "", saveText = "Save", inputType = "text"
}) {
  el.nameDialogTitle.textContent = title;
  el.nameDialogDescription.textContent = description;
  el.nameDialogLabel.textContent = label;
  el.nameInput.type = inputType;
  el.nameInput.autocomplete = inputType === "password" ? "new-password" : "off";
  el.nameInput.value = value;
  el.nameSaveButton.textContent = saveText;
  el.nameDialog.showModal();
  window.setTimeout(() => {
    el.nameInput.focus();
    el.nameInput.select();
  }, 30);
  return new Promise((resolve) => { state.nameDialogResolver = resolve; });
}

function closeNameDialog(value) {
  if (el.nameDialog.open) el.nameDialog.close();
  state.nameDialogResolver?.(value);
  state.nameDialogResolver = null;
}

function askConfirm({ title, message, actionText = "Delete" }) {
  el.confirmTitle.textContent = title;
  el.confirmMessage.textContent = message;
  el.confirmActionButton.textContent = actionText;
  el.confirmDialog.showModal();
  return new Promise((resolve) => { state.confirmDialogResolver = resolve; });
}

function closeConfirmDialog(value) {
  if (el.confirmDialog.open) el.confirmDialog.close();
  state.confirmDialogResolver?.(value);
  state.confirmDialogResolver = null;
}

function setAuthMode(mode) {
  state.authMode = mode;
  const signIn = mode === "signin";
  el.signInTab.classList.toggle("active", signIn);
  el.signUpTab.classList.toggle("active", !signIn);
  el.signInTab.setAttribute("aria-selected", String(signIn));
  el.signUpTab.setAttribute("aria-selected", String(!signIn));
  el.authSubmitButton.textContent = signIn ? "Sign in" : "Create account";
  el.passwordInput.autocomplete = signIn ? "current-password" : "new-password";
  show(el.resetPasswordButton, signIn);
  setAuthMessage("");
}

function renderShell() {
  show(el.setupView, !configReady);
  show(el.authView, configReady && !state.user);
  show(el.appView, configReady && Boolean(state.user));
  show(el.userChip, Boolean(state.user));
  show(el.signOutButton, Boolean(state.user));
  el.userChip.textContent = state.user?.email || "";
  el.userChip.title = state.user?.email || "";
}

async function loadLibrary() {
  if (!state.user) return;
  show(el.homeLoading, true);
  try {
    const [folderResult, documentResult] = await Promise.all([
      supabase
        .from("folders")
        .select("id,user_id,name,created_at,updated_at")
        .eq("user_id", state.user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("documents")
        .select("id,user_id,folder_id,name,storage_path,mime_type,size_bytes,created_at,updated_at")
        .eq("user_id", state.user.id)
        .order("created_at", { ascending: false })
    ]);
    if (folderResult.error) throw folderResult.error;
    if (documentResult.error) throw documentResult.error;
    state.folders = folderResult.data || [];
    state.documents = documentResult.data || [];

    if (state.currentFolder) {
      state.currentFolder =
        state.folders.find((folder) => folder.id === state.currentFolder.id) || null;
      if (!state.currentFolder) showHome();
    }
    renderFolders();
    if (state.currentFolder) renderCurrentFolder();
  } catch (error) {
    toast(friendlyError(error, "Could not load your library."), "error");
  } finally {
    show(el.homeLoading, false);
  }
}

function renderFolders() {
  const query = el.folderSearchInput.value.trim().toLowerCase();
  const counts = new Map();
  let totalBytes = 0;
  state.documents.forEach((doc) => {
    counts.set(doc.folder_id, (counts.get(doc.folder_id) || 0) + 1);
    totalBytes += Number(doc.size_bytes) || 0;
  });

  el.folderCount.textContent = String(state.folders.length);
  el.documentCount.textContent = String(state.documents.length);
  el.storageUsed.textContent = formatBytes(totalBytes);

  const visible = state.folders.filter((folder) =>
    folder.name.toLowerCase().includes(query)
  );
  el.folderGrid.replaceChildren();
  show(el.folderEmptyState, state.folders.length === 0);
  show(el.folderNoResults, state.folders.length > 0 && visible.length === 0);

  visible.forEach((folder) => {
    const card = document.createElement("article");
    card.className = "folder-card";

    const open = document.createElement("button");
    open.type = "button";
    open.className = "folder-open";
    open.setAttribute("aria-label", `Open folder ${folder.name}`);

    const visual = document.createElement("div");
    visual.className = "folder-visual";
    visual.textContent = "▰";
    visual.setAttribute("aria-hidden", "true");

    const title = document.createElement("h2");
    title.textContent = folder.name;
    title.title = folder.name;

    const count = counts.get(folder.id) || 0;
    const meta = document.createElement("p");
    meta.className = "card-meta";
    meta.textContent = `${count} ${count === 1 ? "document" : "documents"} · Created ${formatDate(folder.created_at)}`;

    open.append(visual, title, meta);
    open.addEventListener("click", () => openFolder(folder));

    const actions = document.createElement("div");
    actions.className = "card-actions";
    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "Rename";
    rename.addEventListener("click", () => renameFolder(folder));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger-action";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deleteFolder(folder));
    actions.append(rename, remove);

    card.append(open, actions);
    el.folderGrid.append(card);
  });
}

function showHome() {
  state.currentFolder = null;
  state.currentDocuments = [];
  show(el.homeView, true);
  show(el.folderView, false);
  renderFolders();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openFolder(folder) {
  state.currentFolder = folder;
  el.documentSearchInput.value = "";
  show(el.homeView, false);
  show(el.folderView, true);
  renderCurrentFolder();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderCurrentFolder() {
  if (!state.currentFolder) return;
  state.currentDocuments = state.documents.filter(
    (doc) => doc.folder_id === state.currentFolder.id
  );
  el.currentFolderName.textContent = state.currentFolder.name;
  const count = state.currentDocuments.length;
  const bytes = state.currentDocuments.reduce(
    (sum, doc) => sum + (Number(doc.size_bytes) || 0), 0
  );
  el.currentFolderMeta.textContent =
    `${count} ${count === 1 ? "document" : "documents"} · ${formatBytes(bytes)}`;
  renderDocuments();
}

function renderDocuments() {
  const query = el.documentSearchInput.value.trim().toLowerCase();
  let visible = state.currentDocuments.filter((doc) =>
    doc.name.toLowerCase().includes(query)
  );
  const sort = el.documentSortSelect.value;
  visible = [...visible].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "size") return (Number(b.size_bytes) || 0) - (Number(a.size_bytes) || 0);
    return new Date(b.created_at) - new Date(a.created_at);
  });

  el.documentGrid.replaceChildren();
  show(el.documentEmptyState, state.currentDocuments.length === 0);
  show(el.documentNoResults, state.currentDocuments.length > 0 && visible.length === 0);

  visible.forEach((doc) => {
    const kind = documentKind(doc);
    const card = document.createElement("article");
    card.className = "document-card";

    const open = document.createElement("button");
    open.type = "button";
    open.className = "document-open";
    open.setAttribute("aria-label", `Open ${doc.name}`);

    const badge = document.createElement("div");
    badge.className = `file-badge ${kind}`;
    badge.textContent = (extensionOf(doc.name) || kind).slice(0, 5).toUpperCase();
    badge.setAttribute("aria-hidden", "true");

    const title = document.createElement("h2");
    title.textContent = doc.name;
    title.title = doc.name;

    const meta = document.createElement("p");
    meta.className = "card-meta";
    meta.textContent = `${formatBytes(doc.size_bytes)} · ${formatDate(doc.created_at)}`;

    open.append(badge, title, meta);
    open.addEventListener("click", () => openDocument(doc));

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const view = document.createElement("button");
    view.type = "button";
    view.textContent = "Open";
    view.addEventListener("click", () => openDocument(doc));

    const download = document.createElement("button");
    download.type = "button";
    download.textContent = "Download";
    download.addEventListener("click", () => downloadDocument(doc, download));

    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "Rename";
    rename.addEventListener("click", () => renameDocument(doc));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger-action";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deleteDocument(doc));

    actions.append(view, download, rename, remove);
    card.append(open, actions);
    el.documentGrid.append(card);
  });
}

async function createFolder() {
  const name = await askName({
    title: "New folder",
    description: "Create a private folder for your documents.",
    label: "Folder name",
    saveText: "Create folder"
  });
  if (!name) return;
  try {
    const { error } = await supabase.from("folders").insert({
      user_id: state.user.id,
      name
    });
    if (error) throw error;
    toast("Folder created.", "success");
    await loadLibrary();
  } catch (error) {
    toast(friendlyError(error, "Could not create the folder."), "error");
  }
}

async function renameFolder(folder) {
  const name = await askName({
    title: "Rename folder",
    description: "Choose a new name for this folder.",
    label: "Folder name",
    value: folder.name,
    saveText: "Save name"
  });
  if (!name || name === folder.name) return;
  try {
    const { error } = await supabase
      .from("folders")
      .update({ name, updated_at: new Date().toISOString() })
      .eq("id", folder.id)
      .eq("user_id", state.user.id);
    if (error) throw error;
    toast("Folder renamed.", "success");
    await loadLibrary();
  } catch (error) {
    toast(friendlyError(error, "Could not rename the folder."), "error");
  }
}

async function deleteFolder(folder) {
  const docs = state.documents.filter((doc) => doc.folder_id === folder.id);
  const confirmed = await askConfirm({
    title: "Delete this folder?",
    message: docs.length
      ? `“${folder.name}” and its ${docs.length} ${docs.length === 1 ? "document" : "documents"} will be permanently deleted.`
      : `“${folder.name}” will be permanently deleted.`
  });
  if (!confirmed) return;

  try {
    if (docs.length) {
      const paths = docs.map((doc) => doc.storage_path);
      const { error: storageError } = await supabase.storage.from(BUCKET).remove(paths);
      if (storageError) throw storageError;
    }
    const { error } = await supabase
      .from("folders")
      .delete()
      .eq("id", folder.id)
      .eq("user_id", state.user.id);
    if (error) throw error;
    toast("Folder deleted.", "success");
    if (state.currentFolder?.id === folder.id) showHome();
    await loadLibrary();
  } catch (error) {
    toast(friendlyError(error, "Could not delete the folder."), "error");
    await loadLibrary();
  }
}

async function renameDocument(doc) {
  const name = await askName({
    title: "Rename document",
    description: "Keep the file extension, such as .html or .pdf, so preview keeps working.",
    label: "Document name",
    value: doc.name,
    saveText: "Save name"
  });
  if (!name || name === doc.name) return;
  try {
    const { error } = await supabase
      .from("documents")
      .update({ name, updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .eq("user_id", state.user.id);
    if (error) throw error;
    toast("Document renamed.", "success");
    await loadLibrary();
  } catch (error) {
    toast(friendlyError(error, "Could not rename the document."), "error");
  }
}

async function deleteDocument(doc) {
  const confirmed = await askConfirm({
    title: "Delete this document?",
    message: `“${doc.name}” will be permanently deleted.`
  });
  if (!confirmed) return;
  try {
    const { error: storageError } = await supabase.storage
      .from(BUCKET)
      .remove([doc.storage_path]);
    if (storageError) throw storageError;

    const { error } = await supabase
      .from("documents")
      .delete()
      .eq("id", doc.id)
      .eq("user_id", state.user.id);
    if (error) throw error;
    toast("Document deleted.", "success");
    await loadLibrary();
  } catch (error) {
    toast(friendlyError(error, "Could not delete the document."), "error");
    await loadLibrary();
  }
}

function setUploadStatus(message, progress = null, isError = false) {
  el.uploadStatus.replaceChildren();
  const text = document.createElement("div");
  text.textContent = message;
  el.uploadStatus.append(text);
  if (progress !== null) {
    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${Math.max(0, Math.min(100, progress))}%`;
    track.append(fill);
    el.uploadStatus.append(track);
  }
  el.uploadStatus.classList.toggle("error", isError);
  show(el.uploadStatus, true);
}

async function uploadFiles(fileList) {
  const files = [...fileList];
  if (!files.length || !state.currentFolder || !state.user) return;

  const tooLarge = files.filter((file) => file.size > MAX_FILE_BYTES);
  const accepted = files.filter((file) => file.size <= MAX_FILE_BYTES);
  let completed = 0;
  const failures = [];

  el.chooseFilesButton.disabled = true;
  el.fileInput.disabled = true;

  try {
    for (const file of accepted) {
      const documentId = crypto.randomUUID();
      const storagePath =
        `${state.user.id}/${state.currentFolder.id}/${documentId}-${safeFileName(file.name)}`;
      const mimeType = mimeForFile(file);
      let storageUploaded = false;

      setUploadStatus(
        `Uploading ${completed + 1} of ${accepted.length}: ${file.name}`,
        accepted.length ? (completed / accepted.length) * 100 : 100
      );

      try {
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, file, {
            cacheControl: "3600",
            contentType: mimeType,
            upsert: false
          });
        if (uploadError) throw uploadError;
        storageUploaded = true;

        const { error: metadataError } = await supabase.from("documents").insert({
          id: documentId,
          user_id: state.user.id,
          folder_id: state.currentFolder.id,
          name: file.name,
          storage_path: storagePath,
          mime_type: mimeType,
          size_bytes: file.size
        });
        if (metadataError) throw metadataError;
        completed += 1;
      } catch (error) {
        if (storageUploaded) {
          await supabase.storage.from(BUCKET).remove([storagePath]).catch(() => {});
        }
        failures.push(`${file.name}: ${friendlyError(error, "Upload failed.")}`);
      }

      setUploadStatus(
        `Uploaded ${completed} of ${accepted.length} ${accepted.length === 1 ? "file" : "files"}.`,
        accepted.length ? ((completed + failures.length) / accepted.length) * 100 : 100,
        failures.length > 0
      );
    }

    tooLarge.forEach((file) => {
      failures.push(`${file.name}: larger than 50 MB.`);
    });

    if (completed) {
      toast(`${completed} ${completed === 1 ? "document" : "documents"} uploaded.`, "success");
      await loadLibrary();
    }
    if (failures.length) {
      setUploadStatus(failures.join(" "), 100, true);
      toast("Some files could not be uploaded.", "error");
    } else {
      setUploadStatus("Upload complete.", 100);
      window.setTimeout(() => show(el.uploadStatus, false), 3500);
    }
  } finally {
    el.chooseFilesButton.disabled = false;
    el.fileInput.disabled = false;
    el.fileInput.value = "";
  }
}

async function fetchDocumentBlob(doc) {
  const { data, error } = await supabase.storage.from(BUCKET).download(doc.storage_path);
  if (error) throw error;
  return data;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadDocument(doc, button = null) {
  setBusy(button, true, "Preparing…");
  try {
    const blob = await fetchDocumentBlob(doc);
    triggerDownload(blob, doc.name);
  } catch (error) {
    toast(friendlyError(error, "Could not download the document."), "error");
  } finally {
    setBusy(button, false);
  }
}

function storageShimScript() {
  return `<script>
(() => {
  const makeStorage = () => {
    const data = new Map();
    const storage = {
      get length() { return data.size; },
      key(index) { return [...data.keys()][index] ?? null; },
      getItem(key) {
        key = String(key);
        return data.has(key) ? data.get(key) : null;
      },
      setItem(key, value) { data.set(String(key), String(value)); },
      removeItem(key) { data.delete(String(key)); },
      clear() { data.clear(); }
    };
    return new Proxy(storage, {
      get(target, property) {
        if (property in target) return target[property];
        return data.get(String(property));
      },
      set(target, property, value) {
        if (property in target) return false;
        data.set(String(property), String(value));
        return true;
      },
      deleteProperty(target, property) {
        data.delete(String(property));
        return true;
      },
      has(target, property) {
        return property in target || data.has(String(property));
      },
      ownKeys(target) {
        return [...Reflect.ownKeys(target), ...data.keys()];
      },
      getOwnPropertyDescriptor(target, property) {
        if (data.has(String(property))) {
          return { enumerable: true, configurable: true, value: data.get(String(property)) };
        }
        return Reflect.getOwnPropertyDescriptor(target, property);
      }
    });
  };
  const local = makeStorage();
  const session = makeStorage();
  try {
    Object.defineProperty(window, "localStorage", { value: local, configurable: true });
  } catch (_) {}
  try {
    Object.defineProperty(window, "sessionStorage", { value: session, configurable: true });
  } catch (_) {}
})();
<\/script>`;
}

function prepareHtmlForSandbox(html) {
  const shim = storageShimScript();
  const headMatch = html.match(/<head(?:\s[^>]*)?>/i);
  if (headMatch) {
    const insertAt = headMatch.index + headMatch[0].length;
    return `${html.slice(0, insertAt)}${shim}${html.slice(insertAt)}`;
  }
  const htmlMatch = html.match(/<html(?:\s[^>]*)?>/i);
  if (htmlMatch) {
    const insertAt = htmlMatch.index + htmlMatch[0].length;
    return `${html.slice(0, insertAt)}<head>${shim}</head>${html.slice(insertAt)}`;
  }
  return `<!doctype html><html><head><meta charset="utf-8">${shim}</head><body>${html}</body></html>`;
}

function clearViewerBody() {
  if (state.viewerObjectUrl) URL.revokeObjectURL(state.viewerObjectUrl);
  state.viewerObjectUrl = null;
  el.viewerBody.replaceChildren();
}

function showViewerFallback(doc, message) {
  clearViewerBody();
  const wrap = document.createElement("div");
  wrap.className = "viewer-fallback";
  const card = document.createElement("div");
  card.className = "viewer-fallback-card";
  const title = document.createElement("h2");
  title.textContent = "Preview is not available";
  const text = document.createElement("p");
  text.textContent = message;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button-primary";
  button.textContent = "Download document";
  button.addEventListener("click", () => downloadDocument(doc, button));
  card.append(title, text, button);
  wrap.append(card);
  el.viewerBody.append(wrap);
}

async function openDocument(doc) {
  state.viewerDocument = doc;
  el.viewerTitle.textContent = doc.name;
  el.viewerMeta.textContent = `${formatBytes(doc.size_bytes)} · ${formatDate(doc.created_at)}`;
  show(el.viewer, true);
  document.body.style.overflow = "hidden";
  clearViewerBody();
  const loading = document.createElement("div");
  loading.className = "viewer-loading";
  loading.textContent = "Opening document…";
  el.viewerBody.append(loading);

  try {
    const blob = await fetchDocumentBlob(doc);
    if (state.viewerDocument?.id !== doc.id) return;
    const kind = documentKind(doc);
    clearViewerBody();

    if (kind === "html") {
      const html = await blob.text();
      const frame = document.createElement("iframe");
      frame.title = doc.name;
      // Deliberately no allow-same-origin: uploaded HTML can run its own
      // scripts, but cannot access this app's account, session, or storage.
      frame.sandbox =
        "allow-scripts allow-forms allow-modals allow-popups allow-downloads";
      frame.referrerPolicy = "no-referrer";
      frame.srcdoc = prepareHtmlForSandbox(html);
      el.viewerBody.append(frame);
      return;
    }

    if (kind === "text") {
      const text = await blob.text();
      const pre = document.createElement("pre");
      pre.className = "viewer-text";
      pre.textContent = text;
      el.viewerBody.append(pre);
      return;
    }

    if (!["pdf", "image", "audio", "video"].includes(kind)) {
      showViewerFallback(
        doc,
        "This file type cannot be previewed safely in the browser. Download it to open it with an app on your device."
      );
      return;
    }

    const typedBlob = blob.type
      ? blob
      : new Blob([blob], { type: doc.mime_type || "application/octet-stream" });
    state.viewerObjectUrl = URL.createObjectURL(typedBlob);

    if (kind === "pdf") {
      const frame = document.createElement("iframe");
      frame.title = doc.name;
      frame.src = state.viewerObjectUrl;
      el.viewerBody.append(frame);
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "viewer-media-wrap";
    let media;
    if (kind === "image") {
      media = document.createElement("img");
      media.alt = doc.name;
    } else if (kind === "audio") {
      media = document.createElement("audio");
      media.controls = true;
    } else {
      media = document.createElement("video");
      media.controls = true;
      media.playsInline = true;
    }
    media.src = state.viewerObjectUrl;
    wrap.append(media);
    el.viewerBody.append(wrap);
  } catch (error) {
    showViewerFallback(doc, friendlyError(error, "Could not open this document."));
  }
}

async function closeViewer() {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
  }
  show(el.viewer, false);
  document.body.style.overflow = "";
  state.viewerDocument = null;
  clearViewerBody();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = el.emailInput.value.trim();
  const password = el.passwordInput.value;
  if (!email || !password) {
    setAuthMessage("Enter your email and password.", "error");
    return;
  }
  if (password.length < 6) {
    setAuthMessage("Password must be at least 6 characters.", "error");
    return;
  }

  setBusy(
    el.authSubmitButton,
    true,
    state.authMode === "signin" ? "Signing in…" : "Creating account…"
  );
  setAuthMessage("");
  try {
    if (state.authMode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.href.split("#")[0] }
      });
      if (error) throw error;
      if (!data.session) {
        setAuthMode("signin");
        el.emailInput.value = email;
        setAuthMessage(
          "Account created. Check your email to confirm it, then sign in.",
          "success"
        );
      }
    }
  } catch (error) {
    setAuthMessage(friendlyError(error), "error");
  } finally {
    setBusy(el.authSubmitButton, false);
    el.authSubmitButton.textContent =
      state.authMode === "signin" ? "Sign in" : "Create account";
  }
}

async function resetPassword() {
  const email = el.emailInput.value.trim();
  if (!email) {
    setAuthMessage("Enter your email first, then tap Forgot password.", "error");
    el.emailInput.focus();
    return;
  }
  setBusy(el.resetPasswordButton, true, "Sending…");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href.split("#")[0]
    });
    if (error) throw error;
    setAuthMessage("Password reset email sent. Check your inbox.", "success");
  } catch (error) {
    setAuthMessage(friendlyError(error), "error");
  } finally {
    setBusy(el.resetPasswordButton, false);
  }
}

async function handlePasswordRecovery() {
  const password = await askName({
    title: "Set a new password",
    description: "Enter a new password for your account. It must be at least 6 characters.",
    label: "New password",
    saveText: "Update password",
    inputType: "password"
  });
  if (!password) return;
  if (password.length < 6) {
    toast("Password must be at least 6 characters.", "error");
    return;
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) toast(friendlyError(error), "error");
  else toast("Password updated.", "success");
}

function bindEvents() {
  el.brandButton.addEventListener("click", () => {
    if (state.user) showHome();
  });
  el.signInTab.addEventListener("click", () => setAuthMode("signin"));
  el.signUpTab.addEventListener("click", () => setAuthMode("signup"));
  el.authForm.addEventListener("submit", handleAuthSubmit);
  el.resetPasswordButton.addEventListener("click", resetPassword);
  el.signOutButton.addEventListener("click", async () => {
    await closeViewer();
    const { error } = await supabase.auth.signOut();
    if (error) toast(friendlyError(error), "error");
  });

  el.createFolderButton.addEventListener("click", createFolder);
  el.emptyCreateFolderButton.addEventListener("click", createFolder);
  el.folderSearchInput.addEventListener("input", renderFolders);
  el.backButton.addEventListener("click", showHome);
  el.renameCurrentFolderButton.addEventListener("click", () => {
    if (state.currentFolder) renameFolder(state.currentFolder);
  });
  el.deleteCurrentFolderButton.addEventListener("click", () => {
    if (state.currentFolder) deleteFolder(state.currentFolder);
  });

  el.chooseFilesButton.addEventListener("click", () => el.fileInput.click());
  el.fileInput.addEventListener("change", () => uploadFiles(el.fileInput.files));
  ["dragenter", "dragover"].forEach((eventName) => {
    el.uploadPanel.addEventListener(eventName, (event) => {
      event.preventDefault();
      el.uploadPanel.classList.add("drag-over");
    });
  });
  ["dragleave", "drop"].forEach((eventName) => {
    el.uploadPanel.addEventListener(eventName, (event) => {
      event.preventDefault();
      el.uploadPanel.classList.remove("drag-over");
    });
  });
  el.uploadPanel.addEventListener("drop", (event) => {
    uploadFiles(event.dataTransfer.files);
  });

  el.documentSearchInput.addEventListener("input", renderDocuments);
  el.documentSortSelect.addEventListener("change", renderDocuments);

  el.nameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = el.nameInput.value.trim();
    if (!value) {
      el.nameInput.focus();
      return;
    }
    closeNameDialog(value);
  });
  el.nameCancelButton.addEventListener("click", () => closeNameDialog(null));
  el.nameDialog.addEventListener("cancel", () => closeNameDialog(null));

  el.confirmForm.addEventListener("submit", (event) => {
    event.preventDefault();
    closeConfirmDialog(true);
  });
  el.confirmCancelButton.addEventListener("click", () => closeConfirmDialog(false));
  el.confirmDialog.addEventListener("cancel", () => closeConfirmDialog(false));

  el.viewerCloseButton.addEventListener("click", closeViewer);
  el.viewerDownloadButton.addEventListener("click", () => {
    if (state.viewerDocument) {
      downloadDocument(state.viewerDocument, el.viewerDownloadButton);
    }
  });
  el.viewerFullscreenButton.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.viewer.requestFullscreen();
    } catch (_) {
      toast("Fullscreen is not available in this browser.", "error");
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el.viewer.classList.contains("hidden")) {
      closeViewer();
    }
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    show(el.installButton, true);
  });
  el.installButton.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) return;
    await state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice.catch(() => null);
    state.deferredInstallPrompt = null;
    show(el.installButton, false);
  });
  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    show(el.installButton, false);
    toast("Document Vault installed.", "success");
  });
}

async function init() {
  bindEvents();
  setAuthMode("signin");
  renderShell();

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // The website still works if service-worker registration is unavailable.
    });
  }

  if (!configReady) return;

  const { data, error } = await supabase.auth.getSession();
  if (error) setAuthMessage(friendlyError(error), "error");
  state.user = data.session?.user || null;
  renderShell();
  if (state.user) await loadLibrary();

  supabase.auth.onAuthStateChange((event, session) => {
    state.user = session?.user || null;
    renderShell();
    // Defer database work out of the auth callback.
    window.setTimeout(async () => {
      if (event === "PASSWORD_RECOVERY" && state.user) {
        await loadLibrary();
        handlePasswordRecovery();
        return;
      }
      if (state.user) {
        await loadLibrary();
      } else {
        state.folders = [];
        state.documents = [];
        state.currentFolder = null;
        show(el.homeView, true);
        show(el.folderView, false);
      }
    }, 0);
  });
}

init().catch((error) => {
  console.error(error);
  toast(friendlyError(error, "Document Vault could not start."), "error");
});
