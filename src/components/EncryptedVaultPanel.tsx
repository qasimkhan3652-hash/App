import React, { useState } from 'react';
import { Lock, Upload, Download, Trash2, Search, ShieldCheck, FileLock2 } from 'lucide-react';
import type { DocumentCategory, UserRole, VaultDocument } from '../types';
import { apiRequest, downloadEncryptedDocument } from '../lib/api';

interface EncryptedVaultPanelProps {
  role: UserRole;
  documents: VaultDocument[];
  vaultKeyPersistent: boolean;
  onRefresh: () => Promise<void>;
}

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  employee_id: 'Employee ID',
  driver_license: 'Driver License',
  vehicle_insurance: 'Vehicle Insurance',
  payroll_archive: 'Payroll Archive',
  site_compliance: 'Site Compliance',
  tax_form: 'Tax & W-2 / 1099',
};

export function EncryptedVaultPanel({
  role,
  documents,
  vaultKeyPersistent,
  onRefresh,
}: EncryptedVaultPanelProps) {
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('site_compliance');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [quarter, setQuarter] = useState('Q4');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const years = Array.from(new Set(documents.map((d) => String(d.year)))).sort().reverse();

  const filtered = documents.filter((d) => {
    const matchesSearch =
      !search.trim() ||
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.fileName.toLowerCase().includes(search.toLowerCase()) ||
      d.ownerName.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = filterCategory === 'all' || d.category === filterCategory;
    const matchesYear = filterYear === 'all' || String(d.year) === filterYear;
    return matchesSearch && matchesCategory && matchesYear;
  });

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a document file to encrypt and upload.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const arrayBuf = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const contentBase64 = btoa(binary);

      await apiRequest('/api/documents/upload', {
        method: 'POST',
        body: JSON.stringify({
          title: title || selectedFile.name,
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'application/octet-stream',
          contentBase64,
          category,
          year: Number(year),
          quarter,
        }),
      });
      setTitle('');
      setSelectedFile(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload encrypted document.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(doc: VaultDocument) {
    setError(null);
    try {
      await downloadEncryptedDocument(doc.id, doc.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decryption failed.');
    }
  }

  async function handleDelete(id: string) {
    await apiRequest(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1917]">
            Secure Encrypted Cloud Vault & Historical Archive
          </h2>
          <p className="text-sm text-[#6E655E] mt-0.5">
            Every uploaded document is sealed at rest with AES-256-GCM authenticated encryption and
            verified via SHA-256 checksums.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 text-xs text-[#44403C] bg-white border border-[#E5E0DA] px-3 py-2 rounded-lg">
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
          <span>
            AES-256-GCM Active ·{' '}
            {vaultKeyPersistent ? 'Persistent Vault Key' : 'Session Vault Key (set VAULT_ENCRYPTION_KEY for restarts)'}
          </span>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Encrypted Document Form */}
        <form
          onSubmit={handleUpload}
          className="bg-white border border-[#E5E0DA] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2">
            <FileLock2 className="w-4 h-4 text-[#7C4D1E]" />
            <h3 className="text-sm font-semibold text-[#1C1917]">Encrypt & Upload Document</h3>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44403C] mb-1">Document Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="2026 Driver License / W-2 / Site Inspection"
              className="w-full px-3 py-2 text-sm border border-[#DCD3C8] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44403C] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Archive Year</label>
              <input
                type="number"
                min={2018}
                max={2035}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#44403C] mb-1">Quarter</label>
              <select
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD3C8] rounded-lg"
              >
                {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44403C] mb-1">
              Select File (max 10 MB)
            </label>
            <input
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedFile(file);
                if (file && !title) setTitle(file.name);
              }}
              className="w-full text-xs text-[#57504A] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#DCD3C8] file:text-xs file:font-medium file:bg-[#FAF9F7] file:text-[#1C1917] hover:file:bg-[#EFEAE4]"
            />
          </div>

          <button
            type="submit"
            disabled={uploading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-white bg-[#7C4D1E] hover:bg-[#5C3815] disabled:opacity-60 rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Encrypting & Sealing...' : 'Encrypt & Store in Vault'}</span>
          </button>
        </form>

        {/* Historical Retrieval & Document Table */}
        <div className="lg:col-span-2 bg-white border border-[#E5E0DA] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E5E0DA] bg-[#FAF9F7] flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#8C8278] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search historical records, staff, or filenames..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#DCD3C8] rounded-lg"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#DCD3C8] rounded-lg"
            >
              <option value="all">All Categories</option>
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-white border border-[#DCD3C8] rounded-lg"
            >
              <option value="all">All Years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#EFEAE4]">
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6E655E]">
                No encrypted documents match your current filter.
              </div>
            ) : (
              filtered.map((doc) => (
                <div
                  key={doc.id}
                  className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAF9F7]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      <p className="text-sm font-medium text-[#1C1917] truncate">{doc.title}</p>
                    </div>
                    <p className="text-xs text-[#6E655E] mt-1">
                      {CATEGORY_LABELS[doc.category]} · {doc.year} {doc.quarter} · {doc.ownerName} ·{' '}
                      {(doc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                    <p className="text-[11px] font-mono text-[#8C8278] mt-1 truncate">
                      {doc.encryptionAlgorithm} · SHA-256: {doc.sha256Digest.slice(0, 20)}...
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownload(doc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-white border border-[#DCD3C8] hover:bg-[#F5F2ED] rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Decrypt & Download</span>
                    </button>
                    {role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.id)}
                        className="p-1.5 text-[#8C8278] hover:text-red-700 border border-transparent hover:border-red-200 rounded-lg"
                        title="Delete encrypted file"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
