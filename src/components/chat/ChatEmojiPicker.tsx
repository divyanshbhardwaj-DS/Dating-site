import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface EmojiItem {
  emoji: string;
  name: string;
  keywords: string;
}

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: EmojiItem[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😊',
    emojis: [
      { emoji: '😀', name: 'grinning face', keywords: 'smile happy grin' },
      { emoji: '😃', name: 'grinning face with big eyes', keywords: 'smile happy' },
      { emoji: '😄', name: 'grinning face with smiling eyes', keywords: 'smile happy' },
      { emoji: '😁', name: 'beaming face', keywords: 'grin smile teeth' },
      { emoji: '😆', name: 'grinning squinting face', keywords: 'laugh happy' },
      { emoji: '😅', name: 'grinning face with sweat', keywords: 'laugh relief' },
      { emoji: '😂', name: 'face with tears of joy', keywords: 'laugh cry funny' },
      { emoji: '🤣', name: 'rolling on the floor laughing', keywords: 'lol laugh' },
      { emoji: '😊', name: 'smiling face with smiling eyes', keywords: 'blush happy' },
      { emoji: '😇', name: 'smiling face with halo', keywords: 'angel innocent' },
      { emoji: '🙂', name: 'slightly smiling face', keywords: 'smile' },
      { emoji: '😉', name: 'winking face', keywords: 'wink flirt' },
      { emoji: '😍', name: 'smiling face with heart-eyes', keywords: 'love crush' },
      { emoji: '🥰', name: 'smiling face with hearts', keywords: 'love adore' },
      { emoji: '😘', name: 'face blowing a kiss', keywords: 'kiss love' },
      { emoji: '😗', name: 'kissing face', keywords: 'kiss' },
      { emoji: '😋', name: 'face savoring food', keywords: 'yum tasty' },
      { emoji: '😜', name: 'winking face with tongue', keywords: 'silly playful' },
      { emoji: '🤪', name: 'zany face', keywords: 'crazy silly' },
      { emoji: '🤗', name: 'hugging face', keywords: 'hug warm' },
      { emoji: '🤭', name: 'face with hand over mouth', keywords: 'oops giggle' },
      { emoji: '🤔', name: 'thinking face', keywords: 'think hmm' },
      { emoji: '😐', name: 'neutral face', keywords: 'meh' },
      { emoji: '😴', name: 'sleeping face', keywords: 'sleep tired' },
      { emoji: '😎', name: 'smiling face with sunglasses', keywords: 'cool' },
      { emoji: '🥳', name: 'partying face', keywords: 'party celebrate' },
      { emoji: '😭', name: 'loudly crying face', keywords: 'sad cry' },
      { emoji: '😢', name: 'crying face', keywords: 'sad tear' },
      { emoji: '😡', name: 'pouting face', keywords: 'angry mad' },
      { emoji: '😳', name: 'flushed face', keywords: 'shy embarrassed' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👋',
    emojis: [
      { emoji: '👋', name: 'waving hand', keywords: 'hello hi bye' },
      { emoji: '🤚', name: 'raised back of hand', keywords: 'stop' },
      { emoji: '🖐️', name: 'hand with fingers splayed', keywords: 'hand' },
      { emoji: '✋', name: 'raised hand', keywords: 'stop high five' },
      { emoji: '👌', name: 'OK hand', keywords: 'okay good' },
      { emoji: '🤌', name: 'pinched fingers', keywords: 'italian gesture' },
      { emoji: '🤏', name: 'pinching hand', keywords: 'small' },
      { emoji: '✌️', name: 'victory hand', keywords: 'peace' },
      { emoji: '🤞', name: 'crossed fingers', keywords: 'luck hope' },
      { emoji: '🤟', name: 'love-you gesture', keywords: 'love' },
      { emoji: '🤘', name: 'sign of the horns', keywords: 'rock' },
      { emoji: '🤙', name: 'call me hand', keywords: 'call' },
      { emoji: '👈', name: 'backhand index pointing left', keywords: 'point' },
      { emoji: '👉', name: 'backhand index pointing right', keywords: 'point' },
      { emoji: '👆', name: 'backhand index pointing up', keywords: 'point' },
      { emoji: '👇', name: 'backhand index pointing down', keywords: 'point' },
      { emoji: '☝️', name: 'index pointing up', keywords: 'point' },
      { emoji: '👍', name: 'thumbs up', keywords: 'like yes good' },
      { emoji: '👎', name: 'thumbs down', keywords: 'dislike no' },
      { emoji: '✊', name: 'raised fist', keywords: 'power' },
      { emoji: '👊', name: 'oncoming fist', keywords: 'punch bump' },
      { emoji: '🤛', name: 'left-facing fist', keywords: 'bump' },
      { emoji: '🤜', name: 'right-facing fist', keywords: 'bump' },
      { emoji: '👏', name: 'clapping hands', keywords: 'applause bravo' },
      { emoji: '🙌', name: 'raising hands', keywords: 'celebrate hooray' },
      { emoji: '🙏', name: 'folded hands', keywords: 'please thanks pray' },
      { emoji: '🤝', name: 'handshake', keywords: 'deal agree' },
      { emoji: '💪', name: 'flexed biceps', keywords: 'strong gym' },
      { emoji: '🫶', name: 'heart hands', keywords: 'love' },
      { emoji: '👐', name: 'open hands', keywords: 'hug' },
    ],
  },
  {
    id: 'hearts',
    label: 'Love',
    icon: '❤️',
    emojis: [
      { emoji: '❤️', name: 'red heart', keywords: 'love' },
      { emoji: '🧡', name: 'orange heart', keywords: 'love' },
      { emoji: '💛', name: 'yellow heart', keywords: 'love' },
      { emoji: '💚', name: 'green heart', keywords: 'love' },
      { emoji: '💙', name: 'blue heart', keywords: 'love' },
      { emoji: '💜', name: 'purple heart', keywords: 'love' },
      { emoji: '🖤', name: 'black heart', keywords: 'love' },
      { emoji: '🤍', name: 'white heart', keywords: 'love' },
      { emoji: '🤎', name: 'brown heart', keywords: 'love' },
      { emoji: '💔', name: 'broken heart', keywords: 'sad heartbreak' },
      { emoji: '💕', name: 'two hearts', keywords: 'love' },
      { emoji: '💞', name: 'revolving hearts', keywords: 'love' },
      { emoji: '💓', name: 'beating heart', keywords: 'love' },
      { emoji: '💗', name: 'growing heart', keywords: 'love' },
      { emoji: '💖', name: 'sparkling heart', keywords: 'love sparkle' },
      { emoji: '💘', name: 'heart with arrow', keywords: 'cupid love' },
      { emoji: '💝', name: 'heart with ribbon', keywords: 'gift love' },
      { emoji: '💋', name: 'kiss mark', keywords: 'kiss lips' },
      { emoji: '👩‍❤️‍👨', name: 'couple with heart', keywords: 'love couple' },
      { emoji: '💐', name: 'bouquet', keywords: 'flowers romance' },
      { emoji: '🌹', name: 'rose', keywords: 'flower romance' },
      { emoji: '🥀', name: 'wilted flower', keywords: 'flower' },
      { emoji: '💍', name: 'ring', keywords: 'marriage engagement' },
      { emoji: '💌', name: 'love letter', keywords: 'letter romance' },
    ],
  },
  {
    id: 'animals',
    label: 'Animals',
    icon: '🐶',
    emojis: [
      { emoji: '🐶', name: 'dog face', keywords: 'puppy pet' },
      { emoji: '🐱', name: 'cat face', keywords: 'kitten pet' },
      { emoji: '🐭', name: 'mouse face', keywords: 'animal' },
      { emoji: '🐹', name: 'hamster', keywords: 'pet' },
      { emoji: '🐰', name: 'rabbit face', keywords: 'bunny' },
      { emoji: '🦊', name: 'fox', keywords: 'animal' },
      { emoji: '🐻', name: 'bear', keywords: 'animal' },
      { emoji: '🐼', name: 'panda', keywords: 'animal' },
      { emoji: '🐨', name: 'koala', keywords: 'animal' },
      { emoji: '🐯', name: 'tiger face', keywords: 'animal' },
      { emoji: '🦁', name: 'lion', keywords: 'animal' },
      { emoji: '🐮', name: 'cow face', keywords: 'animal' },
      { emoji: '🐷', name: 'pig face', keywords: 'animal' },
      { emoji: '🐸', name: 'frog', keywords: 'animal' },
      { emoji: '🐵', name: 'monkey face', keywords: 'animal' },
      { emoji: '🐔', name: 'chicken', keywords: 'bird' },
      { emoji: '🐧', name: 'penguin', keywords: 'bird' },
      { emoji: '🐦', name: 'bird', keywords: 'animal' },
      { emoji: '🦄', name: 'unicorn', keywords: 'magic' },
      { emoji: '🐝', name: 'honeybee', keywords: 'bee' },
      { emoji: '🦋', name: 'butterfly', keywords: 'insect' },
      { emoji: '🐢', name: 'turtle', keywords: 'animal' },
      { emoji: '🐙', name: 'octopus', keywords: 'sea' },
      { emoji: '🐬', name: 'dolphin', keywords: 'sea' },
      { emoji: '🐳', name: 'spouting whale', keywords: 'sea' },
      { emoji: '🦈', name: 'shark', keywords: 'sea' },
      { emoji: '🐾', name: 'paw prints', keywords: 'pet' },
      { emoji: '🦉', name: 'owl', keywords: 'bird' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: '🍕',
    emojis: [
      { emoji: '🍕', name: 'pizza', keywords: 'food' },
      { emoji: '🍔', name: 'hamburger', keywords: 'food burger' },
      { emoji: '🍟', name: 'french fries', keywords: 'food' },
      { emoji: '🌭', name: 'hot dog', keywords: 'food' },
      { emoji: '🥪', name: 'sandwich', keywords: 'food' },
      { emoji: '🌮', name: 'taco', keywords: 'food' },
      { emoji: '🌯', name: 'burrito', keywords: 'food' },
      { emoji: '🍜', name: 'steaming bowl', keywords: 'noodles ramen' },
      { emoji: '🍣', name: 'sushi', keywords: 'food' },
      { emoji: '🍱', name: 'bento box', keywords: 'food' },
      { emoji: '🍛', name: 'curry rice', keywords: 'food' },
      { emoji: '🍝', name: 'spaghetti', keywords: 'pasta food' },
      { emoji: '🥗', name: 'green salad', keywords: 'healthy food' },
      { emoji: '🍿', name: 'popcorn', keywords: 'movie snack' },
      { emoji: '🍰', name: 'shortcake', keywords: 'cake dessert' },
      { emoji: '🎂', name: 'birthday cake', keywords: 'birthday dessert' },
      { emoji: '🍩', name: 'doughnut', keywords: 'donut dessert' },
      { emoji: '🍪', name: 'cookie', keywords: 'dessert' },
      { emoji: '🍫', name: 'chocolate bar', keywords: 'sweet' },
      { emoji: '🍬', name: 'candy', keywords: 'sweet' },
      { emoji: '🍦', name: 'soft ice cream', keywords: 'dessert' },
      { emoji: '☕', name: 'hot beverage', keywords: 'coffee tea' },
      { emoji: '🍵', name: 'teacup without handle', keywords: 'tea' },
      { emoji: '🧋', name: 'bubble tea', keywords: 'boba drink' },
      { emoji: '🥤', name: 'cup with straw', keywords: 'drink soda' },
      { emoji: '🍹', name: 'tropical drink', keywords: 'cocktail' },
      { emoji: '🥂', name: 'clinking glasses', keywords: 'cheers toast' },
      { emoji: '🍷', name: 'wine glass', keywords: 'drink' },
    ],
  },
  {
    id: 'activities',
    label: 'Fun',
    icon: '🎉',
    emojis: [
      { emoji: '🎉', name: 'party popper', keywords: 'celebrate party' },
      { emoji: '🎊', name: 'confetti ball', keywords: 'celebrate' },
      { emoji: '🎁', name: 'wrapped gift', keywords: 'present' },
      { emoji: '🎈', name: 'balloon', keywords: 'party' },
      { emoji: '🎀', name: 'ribbon', keywords: 'bow' },
      { emoji: '🎵', name: 'musical note', keywords: 'music' },
      { emoji: '🎶', name: 'musical notes', keywords: 'music' },
      { emoji: '🎤', name: 'microphone', keywords: 'sing karaoke' },
      { emoji: '🎧', name: 'headphone', keywords: 'music' },
      { emoji: '🎸', name: 'guitar', keywords: 'music' },
      { emoji: '🎬', name: 'clapper board', keywords: 'movie film' },
      { emoji: '🎮', name: 'video game', keywords: 'gaming' },
      { emoji: '🎯', name: 'bullseye', keywords: 'target darts' },
      { emoji: '🎨', name: 'artist palette', keywords: 'art paint' },
      { emoji: '📸', name: 'camera with flash', keywords: 'photo' },
      { emoji: '📷', name: 'camera', keywords: 'photo' },
      { emoji: '🎓', name: 'graduation cap', keywords: 'school' },
      { emoji: '🏆', name: 'trophy', keywords: 'win award' },
      { emoji: '⚽', name: 'soccer ball', keywords: 'football sport' },
      { emoji: '🏀', name: 'basketball', keywords: 'sport' },
      { emoji: '🏏', name: 'cricket game', keywords: 'sport bat' },
      { emoji: '🎾', name: 'tennis', keywords: 'sport' },
      { emoji: '🏸', name: 'badminton', keywords: 'sport' },
      { emoji: '🏋️', name: 'person lifting weights', keywords: 'gym workout' },
      { emoji: '🧘', name: 'person in lotus position', keywords: 'yoga meditation' },
      { emoji: '🏃', name: 'person running', keywords: 'run exercise' },
    ],
  },
  {
    id: 'travel',
    label: 'Travel',
    icon: '✈️',
    emojis: [
      { emoji: '✈️', name: 'airplane', keywords: 'flight travel' },
      { emoji: '🚗', name: 'automobile', keywords: 'car drive' },
      { emoji: '🚕', name: 'taxi', keywords: 'cab' },
      { emoji: '🚲', name: 'bicycle', keywords: 'cycle' },
      { emoji: '🏍️', name: 'motorcycle', keywords: 'bike' },
      { emoji: '🚂', name: 'locomotive', keywords: 'train' },
      { emoji: '🚢', name: 'ship', keywords: 'cruise' },
      { emoji: '⛵', name: 'sailboat', keywords: 'boat' },
      { emoji: '🏖️', name: 'beach with umbrella', keywords: 'vacation' },
      { emoji: '🏝️', name: 'desert island', keywords: 'beach vacation' },
      { emoji: '🏔️', name: 'snow-capped mountain', keywords: 'mountains' },
      { emoji: '🏕️', name: 'camping', keywords: 'tent' },
      { emoji: '🌅', name: 'sunrise', keywords: 'sun morning' },
      { emoji: '🌇', name: 'sunset', keywords: 'sun evening' },
      { emoji: '🌃', name: 'night with stars', keywords: 'city night' },
      { emoji: '🗼', name: 'Tokyo tower', keywords: 'city landmark' },
      { emoji: '🏰', name: 'castle', keywords: 'building' },
      { emoji: '⛰️', name: 'mountain', keywords: 'nature' },
      { emoji: '🌋', name: 'volcano', keywords: 'nature' },
      { emoji: '🏠', name: 'house', keywords: 'home' },
      { emoji: '🏢', name: 'office building', keywords: 'city work' },
      { emoji: '📍', name: 'round pushpin', keywords: 'location pin' },
      { emoji: '🗺️', name: 'world map', keywords: 'travel' },
      { emoji: '🌍', name: 'globe showing Europe-Africa', keywords: 'world earth' },
      { emoji: '🌙', name: 'crescent moon', keywords: 'night' },
      { emoji: '☀️', name: 'sun', keywords: 'sunny weather' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: '✨',
    emojis: [
      { emoji: '✨', name: 'sparkles', keywords: 'shine magic' },
      { emoji: '⭐', name: 'star', keywords: 'favorite' },
      { emoji: '🌟', name: 'glowing star', keywords: 'shine' },
      { emoji: '💫', name: 'dizzy', keywords: 'star sparkle' },
      { emoji: '🔥', name: 'fire', keywords: 'hot flame lit' },
      { emoji: '💯', name: 'hundred points', keywords: 'perfect' },
      { emoji: '✅', name: 'check mark button', keywords: 'done yes' },
      { emoji: '❌', name: 'cross mark', keywords: 'no wrong' },
      { emoji: '❓', name: 'question mark', keywords: 'ask' },
      { emoji: '❗', name: 'exclamation mark', keywords: 'important' },
      { emoji: '💤', name: 'zzz', keywords: 'sleep' },
      { emoji: '💦', name: 'sweat droplets', keywords: 'water' },
      { emoji: '🎶', name: 'musical notes', keywords: 'music' },
      { emoji: '🕶️', name: 'sunglasses', keywords: 'cool' },
      { emoji: '👑', name: 'crown', keywords: 'king queen royal' },
      { emoji: '💎', name: 'gem stone', keywords: 'diamond' },
      { emoji: '🪄', name: 'magic wand', keywords: 'magic' },
      { emoji: '🎀', name: 'ribbon', keywords: 'bow' },
      { emoji: '💡', name: 'light bulb', keywords: 'idea' },
      { emoji: '📌', name: 'pushpin', keywords: 'pin' },
      { emoji: '🎯', name: 'bullseye', keywords: 'target' },
      { emoji: '🔔', name: 'bell', keywords: 'notification' },
      { emoji: '🎊', name: 'confetti ball', keywords: 'celebrate' },
      { emoji: '💌', name: 'love letter', keywords: 'message' },
    ],
  },
];

interface ChatEmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export default function ChatEmojiPicker({ onSelect, onClose }: ChatEmojiPickerProps) {
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState(EMOJI_CATEGORIES[0].id);

  const activeCategory = EMOJI_CATEGORIES.find((category) => category.id === categoryId) || EMOJI_CATEGORIES[0];
  const normalizedQuery = query.trim().toLowerCase();

  const filteredResults = useMemo(() => {
    if (!normalizedQuery) return activeCategory.emojis;
    const seen = new Set<string>();
    const matches: EmojiItem[] = [];
    for (const category of EMOJI_CATEGORIES) {
      for (const item of category.emojis) {
        if (seen.has(item.emoji)) continue;
        const haystack = `${item.name} ${item.keywords} ${item.emoji}`.toLowerCase();
        if (haystack.includes(normalizedQuery)) {
          seen.add(item.emoji);
          matches.push(item);
        }
      }
    }
    return matches;
  }, [activeCategory, normalizedQuery]);

  return (
    <div
      className="wa-emoji-picker"
      role="dialog"
      aria-label="Emoji picker"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2 px-1 pb-2">
        <div className="wa-picker-search flex-1">
          <Search size={15} className="shrink-0" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search emoji"
            aria-label="Search emoji"
            className="wa-picker-search-input"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="wa-icon-btn !h-8 !w-8"
          aria-label="Close emoji picker"
          title="Close emoji picker"
        >
          <X size={17} />
        </button>
      </div>

      {!normalizedQuery && (
        <div className="scrollbar-none mb-2 flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Emoji categories">
          {EMOJI_CATEGORIES.map((category) => {
            const active = category.id === activeCategory.id;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryId(category.id)}
                className={`wa-emoji-category ${active ? 'wa-emoji-category-active' : ''}`}
              >
                <span aria-hidden="true">{category.icon}</span>
                <span>{category.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {filteredResults.length === 0 ? (
        <p className="wa-picker-empty">No emoji found. Try another search.</p>
      ) : (
        <div className="wa-emoji-grid" role="list" aria-label={normalizedQuery ? 'Emoji search results' : `${activeCategory.label} emojis`}>
          {filteredResults.map((item, index) => (
            <button
              key={`${item.emoji}-${index}`}
              type="button"
              role="listitem"
              className="wa-emoji-cell"
              title={item.name}
              aria-label={item.name}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onSelect(item.emoji)}
            >
              <span className="emoji text-[23px] leading-none" aria-hidden="true">
                {item.emoji}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
