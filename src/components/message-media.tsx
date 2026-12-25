/** A message's attachment. MMS rows carry no media_type and are pictures. */
export function MessageMedia({ url, type, className = "" }: { url: string; type?: string | null; className?: string }) {
  if (type === "audio") return <audio controls preload="none" src={url} className={`w-64 max-w-full ${className}`} />;
  if (type === "video") return <video controls preload="metadata" src={url} className={`max-w-full rounded-lg ${className}`} />;
  if (type === "document") {
    return (
      <a href={url} target="_blank" rel="noreferrer" className={`block text-sm underline ${className}`}>
        📄 Open document
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className={`block ${className}`}>
      <img src={url} alt="Picture message" className="max-w-full rounded-lg" />
    </a>
  );
}
