import { Camera, FileText, Gift, Headphones, Image as ImageIcon, Smile, X } from 'lucide-react';

interface ChatAttachmentSheetProps {
  onClose: () => void;
  onCamera: () => void;
  onMedia: () => void;
  onDocument: () => void;
  onAudio: () => void;
  onEmoji: () => void;
  onGift: () => void;
  disabled?: boolean;
}

export default function ChatAttachmentSheet({
  onClose,
  onCamera,
  onMedia,
  onDocument,
  onAudio,
  onEmoji,
  onGift,
  disabled = false,
}: ChatAttachmentSheetProps) {
  const options = [
    {
      id: 'camera',
      title: 'Camera',
      subtitle: 'Take a photo or video',
      icon: Camera,
      action: onCamera,
      testId: 'attach-camera',
    },
    {
      id: 'media',
      title: 'Photos & Videos',
      subtitle: 'Choose from your device',
      icon: ImageIcon,
      action: onMedia,
      testId: 'attach-media',
    },
    {
      id: 'document',
      title: 'Document',
      subtitle: 'PDF, Office, text or ZIP',
      icon: FileText,
      action: onDocument,
      testId: 'attach-document',
    },
    {
      id: 'audio',
      title: 'Audio',
      subtitle: 'Share an audio file',
      icon: Headphones,
      action: onAudio,
      testId: 'attach-audio',
    },
    {
      id: 'emoji',
      title: 'Emoji',
      subtitle: 'Insert an emoji',
      icon: Smile,
      action: onEmoji,
      testId: 'attach-emoji',
    },
    {
      id: 'gift',
      title: 'Emoji gift',
      subtitle: 'Send a gift with coins',
      icon: Gift,
      action: onGift,
      testId: 'attach-gift',
    },
  ];

  return (
    <>
      <div
        className="wa-sheet-backdrop sm:hidden"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className="wa-attach-sheet"
        role="dialog"
        aria-modal="false"
        aria-label="Send attachment"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="wa-sheet-handle sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-1 pb-2">
          <div>
            <p className="wa-sheet-heading">Share with your chat</p>
            <p className="wa-sheet-caption">Choose what you want to send</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="wa-sheet-close"
            aria-label="Close attachments"
            title="Close attachments"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-1.5">
          {options.map((option) => {
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitem"
                data-testid={option.testId}
                disabled={disabled}
                onClick={() => {
                  onClose();
                  option.action();
                }}
                className="wa-sheet-option"
              >
                <span className="wa-sheet-option-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="wa-sheet-title block">{option.title}</span>
                  <span className="wa-sheet-subtitle block">{option.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
