import { getSpotifyAccessToken } from './auth.js';
import { cleanWordsFromTrackName } from './utils.js';

/**
 * @typedef {Object} SpotifyArtist
 * @property {string} id
 * @property {string} name
 * @property {string} type
 * @property {string} uri
 * @property {Object} external_urls
 * @property {string} external_urls.spotify
 * @property {string} href
 */

/**
 * @typedef {Object} SpotifyAlbum
 * @property {string} id
 * @property {string} name
 * @property {string} album_type
 * @property {string} type
 * @property {string} uri
 * @property {string} release_date
 * @property {string} release_date_precision
 * @property {number} total_tracks
 * @property {Object} external_urls
 * @property {string} external_urls.spotify
 * @property {string} href
 * @property {Array<{url: string; width: number; height: number}>} images
 * @property {Array<string>} available_markets
 * @property {Array<SpotifyArtist>} artists
 */

/**
 * @typedef {Object} SpotifyTrackResponse
 * @property {string} id
 * @property {string} name
 * @property {number} duration_ms
 * @property {boolean} explicit
 * @property {string} type
 * @property {string} uri
 * @property {number} track_number
 * @property {number} disc_number
 * @property {number} popularity
 * @property {boolean} is_local
 * @property {string | null} preview_url
 * @property {Object} external_urls
 * @property {string} external_urls.spotify
 * @property {Object} external_ids
 * @property {string} external_ids.isrc
 * @property {string} href
 * @property {Array<SpotifyArtist>} artists
 * @property {SpotifyAlbum} album
 * @property {Array<string>} available_markets
 */

/**
 * @typedef {SpotifyTrackResponse & {
 *   trackId: string
 *   cover: string | null
 * }} ProcessedTrack
 */

/**
 * @param {SpotifyTrackResponse} track
 * @returns {ProcessedTrack}
 */
export const spotifyResponseToTrack = (track) => ({
  ...track,
  cover: track.album.images[0]?.url ?? null,
  trackId: track.id,
});

const trackParams = {
  locale: 'en-US',
  market: 'NZ',
  type: 'track',
};

const PRECISE_SEARCH_SEPARATOR = ' | ';

/**
 * @param { string } q
 * @returns { Promise<Record<string, any>> }
 */
export const searchSpotifyAPI = async (q) => {
  try {
    const { accessToken } = await getSpotifyAccessToken();
    const trackIdRegex = /^(track):([a-zA-Z0-9]+)$/

    let query = q.toLowerCase().trim();

    const headers = {
      'Authorization': `Bearer ${accessToken}`,
    };

    if (q.match(trackIdRegex)) {
      const [_, id] = q.split(trackIdRegex).filter(Boolean);
      const resp = await fetch(`https://api.spotify.com/v1/tracks/${id}`, {headers});
      if (!resp.ok) throw new Error('Failed to find track on Spotify.');
      return await resp.json();
    }

    else if (query.includes(PRECISE_SEARCH_SEPARATOR)) {
      const [artist, title, album] = query.split(PRECISE_SEARCH_SEPARATOR).map((s) => s.trim().toLowerCase());
      const albumQuery = album ? `album:"${album}"` : '';
      query = `track:"${title}" artist:"${artist}" ${albumQuery}`.trim();
    }

    const params = new URLSearchParams({ q: query, ...trackParams });
    const resp = await fetch(`https://api.spotify.com/v1/search?${params.toString()}`, {headers});
    if (!resp.ok) throw new Error('Failed to search track on Spotify.');
    const data = await resp.json();
    return data.tracks.items;
  } catch (error) {
    throw new Error(error.message || 'An unknown error occurred.');
  }
}

/**
 * Calculate a match score between a query and a track
 * @param { string } query
 * @param { Record<string, any> } track
 * @returns { number }
 */
const calculateMatchScore = (query, track) => {
  // Match only for words 3+ characters (to avoid "a", "by", etc.)
  const MIN_WORD_LENGTH = 3;

  const queryWords = query.toLowerCase().split(/\s+/).filter(word => word.length > 0);
  const trackTitle = cleanWordsFromTrackName(track.name.toLowerCase());

  // Normalize punctuation: remove dashes and parentheses before splitting
  const normalizedTitle = trackTitle.replace(/[\-\(\)\[\]]/g, ' ').replace(/\s+/g, ' ');
  const artistNames = track.artists.map((a) => cleanWordsFromTrackName(a.name.toLowerCase()));

  let score = 0;

  // Score based on title matches
  const titleWords = normalizedTitle.split(/\s+/).filter(word => word.length > 0);
  for (const queryWord of queryWords) {
    if (titleWords.includes(queryWord)) {
      // Exact word match in title
      score += 15;
    } else if (queryWord.length >= MIN_WORD_LENGTH && normalizedTitle.includes(queryWord)) {
      score += 8;
    }
  }

  // Score based on artist matches, with differentiation for primary vs. secondary artists
  for (let i = 0; i < artistNames.length; i++) {
    const artist = artistNames[i];
    const isPrimaryArtist = i === 0;
    
    const artistWords = artist.split(/\s+/).filter(word => word.length > 0);
    for (const queryWord of queryWords) {
      if (artistWords.includes(queryWord)) {
        // Exact word match in artist
        // Primary artist gets higher score (20) than remix/feature artists (8)
        score += isPrimaryArtist ? 20 : 8;
      } else if (queryWord.length >= MIN_WORD_LENGTH && artist.includes(queryWord)) {
        // Substring match - primary artist gets higher score (10) than others (3)
        score += isPrimaryArtist ? 10 : 3;
      }
    }
  }

  // Bonus for title-artist combo coverage
  const titleMatch = queryWords.some((word) => 
    titleWords.includes(word) || (word.length >= MIN_WORD_LENGTH && normalizedTitle.includes(word)),
  );
  const artistMatch = queryWords.some((word) => artistNames.some((artist) => {
    const artistWords = artist.split(/\s+/).filter((w) => w.length > 0);
    return artistWords.includes(word) || (word.length >= MIN_WORD_LENGTH && artist.includes(word));
  }));
  if (titleMatch && artistMatch) {
    score += 15;
  }

  // Penalty for extra words in the track title not in the query
  // This penalizes tracks that have more info than the user provided
  const extraTitleWords = titleWords.filter((titleWord) => 
    !queryWords.some((queryWord) => 
      titleWord === queryWord || (queryWord.length >= MIN_WORD_LENGTH && titleWord.includes(queryWord)),
    ),
  );
  score -= extraTitleWords.length * 8;

  return Math.max(0, score);
};

/**
 * @param { string | null } q
 * @param { boolean } retryImprecise
 * @returns { Promise<ReturnType<typeof spotifyResponseToTrack> | null> }
 */
export const searchSpotifyTrack = async (q, retryImprecise = false) => {
  if (!q) {
    throw new Error('No song provided for Spotify track search.');
  }

  try {
    const trackOrTracks = await searchSpotifyAPI(q);
    const query = q.toLowerCase().trim();

    if (!Array.isArray(trackOrTracks)) {
      return spotifyResponseToTrack(trackOrTracks);
    }

    if (query.includes(PRECISE_SEARCH_SEPARATOR)) {
      const [artist, title, album] = query.split(PRECISE_SEARCH_SEPARATOR).map((s) => s.trim().toLowerCase());
      const track = trackOrTracks.find((item) => {
        const cleanTitle = cleanWordsFromTrackName(item.name.toLowerCase());
        const artists = item.artists.map((a) => a.name.toLowerCase());
        const cleanAlbum = cleanWordsFromTrackName(item.album.name?.toLowerCase() ?? '');
        return (
          cleanTitle === cleanWordsFromTrackName(title) &&
          artists.includes(artist) &&
          (album ? cleanAlbum === cleanWordsFromTrackName(album) : true)
        );
      });

      if (!track) {
        if (!retryImprecise) {
          throw new Error('No matching track found on Spotify.');
        }
        const impreciseQuery = cleanWordsFromTrackName(q.replace(PRECISE_SEARCH_SEPARATOR, ' '));
        return await searchSpotifyTrack(impreciseQuery);
      }
      return spotifyResponseToTrack(track);
    }

    // Find the best matching track based on query similarity
    let bestTrack = null;
    let bestScore = 0;

    for (const track of trackOrTracks) {
      const score = calculateMatchScore(query, track);
      if (score > bestScore) {
        bestScore = score;
        bestTrack = track;
      }
    }

    if (!bestTrack) {
      throw new Error('No matching track found on Spotify.');
    }

    return spotifyResponseToTrack(bestTrack);
  } catch (error) {
    throw new Error(error.message || 'An unknown error occurred.');
  }
};

/**
 * @param { string } trackId
 * @returns { Promise<ReturnType<typeof spotifyResponseToTrack>> }
 */
export const getSpotifyTrack = async (trackId) => {
  try {
    const { accessToken } = await getSpotifyAccessToken();
    const resp = await fetch(`https://api.spotify.com/v1/tracks/${trackId}`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (!resp.ok) throw new Error('Failed to get track from Spotify.');
    const song = await resp.json();
    return spotifyResponseToTrack(song);
  } catch (error) {
    throw new Error(error.message || 'An unknown error occurred.');
  }
};

/**
 * @param { ReturnType<typeof spotifyResponseToTrack> } track
 * @returns { Promise<{
 *   acousticness: number;
 *   album_name: string;
 *   artist_name: string;
 *   bpm: number;
 *   camelot: string;
 *   danceability: number;
 *   duration_ms: number;
 *   energy: number;
 *   genre: string;
 *   instrumentalness: number;
 *   key: number;
 *   key_int: number;
 *   liveness: number;
 *   loudness_db: number;
 *   mood: string;
 *   release_date: string;
 *   speechiness: number;
 *   time_signature: number;
 *   track_name: string;
 *   valence: number;
 * } | {
 *   status: string;
 *   outcome: string;
 *   message: string;
 *   retry_after_seconds: number;
 * }> }
 */
export const getSpotifyTrackAudioFeatures = async (track) => {
  try {
    const resp = await fetch(
      `https://api.freqblog.com/lookup?track=${track.name}&artist=${track.artists[0].name}`,
      {
        headers: {
          'X-Api-Key': process.env.FREQBLOG_API_KEY,
        },
      },
    );

    if (!resp.ok) throw new Error('Failed to get audio features from Spotify.');
    return await resp.json();
  } catch (error) {
    throw new Error(error.message || 'An unknown error occurred.');
  }
};
