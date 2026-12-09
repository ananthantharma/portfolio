import {useEffect, useState} from 'react';
import {useSession} from 'next-auth/react';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
}

interface GoogleDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect?: (file: DriveFile) => void;
  folderId?: string;
}

export default function GoogleDriveModal({isOpen, onClose, onSelect, folderId = 'root'}: GoogleDriveModalProps) {
  const {data: session} = useSession();
  // Connected gate only — the access token is never exposed to the browser.
  const driveConnected = !!session?.user?.googleApiEnabled;
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState<DriveFile[]>([]);

  useEffect(() => {
    if (!isOpen || !driveConnected) return;
    setLoading(true);
    setError(null);
    fetch(`/api/drive/files?folder=${encodeURIComponent(folderId)}`)
      .then(async res => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then(data => {
        const items = data.files || [];
        setFiles(items);
        setShown(items);
      })
      .catch(err => setError(err.message || 'Failed to load Drive files'))
      .finally(() => setLoading(false));
  }, [isOpen, driveConnected, folderId]);

  useEffect(() => {
    if (!search) {
      setShown(files);
    } else {
      setShown(files.filter(f => f.name.toLowerCase().includes(search.toLowerCase())));
    }
  }, [search, files]);

  const iconFor = (mimeType: string) => {
    if (mimeType.includes('folder')) return '📁';
    if (mimeType.includes('pdf')) return '📄';
    if (mimeType.includes('sheet') || mimeType.includes('excel')) return '📊';
    if (mimeType.includes('document') || mimeType.includes('word')) return '📝';
    if (mimeType.startsWith('image/')) return '🖼️';
    return '📄';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">Select from Google Drive</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700 text-xl">×</button>
        </div>
        {!driveConnected ? (
          <p className="p-4 text-sm text-gray-600">Sign in with Google to connect Drive.</p>
        ) : (
          <>
            <div className="p-4 border-b">
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search files..."
                className="w-full px-3 py-2 border rounded-md"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {loading && <p className="text-gray-500">Loading...</p>}
              {error && <p className="text-red-500">{error}</p>}
              {!loading && driveConnected && !shown.length && <p className="text-gray-500">No files found</p>}
              <ul className="space-y-2">
                {shown.map(file => (
                  <li
                    key={file.id}
                    onClick={() => onSelect?.(file)}
                    className="flex items-center gap-3 p-2 rounded hover:bg-gray-100 cursor-pointer"
                  >
                    <span className="text-xl">{iconFor(file.mimeType)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{file.name}</p>
                      {file.modifiedTime && (
                        <p className="text-xs text-gray-500">{new Date(file.modifiedTime).toLocaleString()}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
