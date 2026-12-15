import { getSpotifyPresence } from '../discord/index.js';
import { spotifyResponseToTrack } from './search.js';

/**
 * @typedef {Object} TrackTextOptions
 * @property {'small' | 'normal'} size
 * @property {'link' | 'text'} type
 */

/**
 * @param { Awaited<ReturnType<typeof spotifyResponseToTrack>> } details
 * @param { string | undefined } userId
 * @param { TrackTextOptions } options
 * @returns { string }
 */
export const getEmbeddedTrackText = (details, userId, { size = 'normal', type = 'text' } = {}) => {
  const { name, artists, trackId } = details;
  const prefix = userId ? `**<@${userId}>**: ` : '';
  const trackText = `**${name}** by ${artists.map(artist => artist.name).join(', ')}`;
  const markdownTextSize = size === 'small' ? '-#' : '';
  const markdownTextType = type === 'link' ? `[${trackText}](${`https://open.spotify.com/track/${trackId}`})` : trackText;
  return prefix + `${markdownTextSize} ${markdownTextType}`.trim();
};

/**
 * @param { Object } param0
 * @param { Awaited<ReturnType<typeof getSpotifyPresence>> } param0.spotify
 * @param { string | undefined } param0.userId
 * @param { TrackTextOptions } options
 * @returns { string }
 */
export const getTrackMessage = ({ spotify, userId }, options) => {
  if (typeof spotify === 'string') return spotify;
  return getEmbeddedTrackText(spotify, userId, options);
};

/**
 * @param { ReturnType<typeof spotifyResponseToTrack>['album'] } album
 * @returns { string } Formatted date (e.g., "August 29, 2025", "August 2025", or "2025")
 */
export const formatReleaseDate = (album) => {
  const { release_date, release_date_precision } = album;
  const date = new Date(release_date + 'T00:00:00Z');
  
  switch (release_date_precision) {
    case 'month':
      return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
    case 'year':
      return date.toLocaleDateString('en-US', { year: 'numeric' });
    default:
      return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }
};

/**
 * @param { string } trackName
 * @returns { string }
 */
export const cleanWordsFromTrackName = (trackName) => {
  // Words that need exact/full matches (case-insensitive)
  const fullMatchWords = ['original mix', 'radio mix', 'radio edit'];

  // Words/patterns that are partial matches (can appear within other text)
  const partialMatchWords = ['feat.', 'feat', 'ft.', 'ft', 'with', 'w/'];

  let result = trackName;

  // Remove full match words - these are exact matches in any bracket format
  fullMatchWords.forEach((pattern) => {
    // Match (pattern), [pattern], or - pattern at end
    const regexes = [
      new RegExp(`\\s*\\(\\s*${pattern}\\s*\\)`, 'i'),
      new RegExp(`\\s*\\[\\s*${pattern}\\s*\\]`, 'i'),
      new RegExp(`\\s*-\\s*${pattern}\\s*$`, 'i'),
    ];
    regexes.forEach((regex) => {
      result = result.replace(regex, '');
    });
  });

  // Remove partial match words
  const words = result.toLowerCase().split(' ');
  const index = words.findIndex((word) => partialMatchWords.some((w) => word.includes(w)));

  if (index === -1) return result.trim();

  const word = words[index];

  // Handle different bracket/separator types
  if (word.includes('(')) {
    const closingIndex = words.findIndex((w, i) => i >= index && w.includes(')'));
    if (closingIndex !== -1) {
      return [words.slice(0, index).join(' '), words.slice(closingIndex + 1).join(' ')].join(' ').trim();
    }
  } else if (word.includes('[')) {
    const closingIndex = words.findIndex((w, i) => i >= index && w.includes(']'));
    if (closingIndex !== -1) {
      return [words.slice(0, index).join(' '), words.slice(closingIndex + 1).join(' ')].join(' ').trim();
    }
  } else {
    const dashIndex = words.findIndex((w, i) => i >= index && w === '-');
    if (dashIndex !== -1) {
      return words.slice(0, index).join(' ').trim();
    }
  }

  return result.trim();
};

/**
 * @param { number } durationMs
 * @param { boolean } suffix
 * @returns { string }
 */
export const getTrackDuration = (durationMs, suffix = true) => {
  const minutes = Math.floor(durationMs / 60000);
  const seconds = String(Math.floor((durationMs % 60000) / 1000)).padStart(2, '0');
  return `${minutes}:${seconds} ${suffix ? 'minutes' : ''}`.trim();
};

/**
 * @param { number } key
 * @param { number } mode
 * @returns { string }
 */
export const getPitchClassNotation = (key, mode) => {
  const minorOrMajor = mode === 1 ? ' major' : ' minor';

  switch (key) {
    case 0: return 'C' + minorOrMajor;
    case 1: return 'C♯' + minorOrMajor;
    case 2: return 'D' + minorOrMajor;
    case 3: return 'E♭' + minorOrMajor;
    case 4: return 'E' + minorOrMajor;
    case 5: return 'F' + minorOrMajor;
    case 6: return 'F♯' + minorOrMajor;
    case 7: return 'G' + minorOrMajor;
    case 8: return 'A♭' + minorOrMajor;
    case 9: return 'A' + minorOrMajor;
    case 10: return 'B♭' + minorOrMajor;
    case 11: return 'B' + minorOrMajor;
    default: return 'Unknown';
  }
};
