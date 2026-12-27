import { useState } from 'react';

/** Decorative: the nickname is always written next to it. */
export function Avatar({ imageUrl, nickname }: { imageUrl: string | null; nickname: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = imageUrl?.startsWith('/api/v1/profiles/') ? imageUrl : null;
  return (
    <span className="avatar" aria-hidden="true">
      {url && url !== failedUrl ? (
        <img src={url} alt="" onError={() => setFailedUrl(url)} />
      ) : (
        Array.from(nickname)[0]
      )}
    </span>
  );
}
