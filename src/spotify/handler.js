import { MessageFlags, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { Vibrant } from 'node-vibrant/node';

import { getServerUser, getSpotifyPresence, isUserListeningToSpotify } from '../discord/index.js';
import { searchLastfmTrack } from '../lastfm/search.js';
import { getSpotifyTrackLastfmLink, isUserSavedAsLastfmUser } from '../lastfm/utils.js';
import { getSpotifyTrackAudioFeatures, searchSpotifyTrack, spotifyResponseToTrack } from './search.js';
import {
  checkMaxRequests,
  isCommandSelfAsk,
  isCommandSpecificSongRequest,
  isCommandUserRequest,
} from '../utils.js';
import {
  formatReleaseDate,
  getEmbeddedTrackText,
  getPitchClassNotation,
  getTrackDuration,
  getTrackMessage,
} from './utils.js';

const SPOTIFY_GREEN = 0x1DB954;

/**
 * @param { string } imageUrl
 * @returns { Promise<number> } Color as hex number
 */
const getDominantColor = async (imageUrl) => {
  try {
    const palette = await Vibrant.from(imageUrl).getPalette();
    return parseInt(palette.Vibrant.hex.slice(1), 16);
  } catch (error) {
    console.error('Failed to extract dominant color:', error);
    return SPOTIFY_GREEN;
  }
};

/**
 * @param { ReturnType<typeof spotifyResponseToTrack> } track 
 * @returns { Promise<{ embed: EmbedBuilder, row: ActionRowBuilder }> }
 */
const createTrackEmbed = async (track) => {
  const spotifyUrl = `https://open.spotify.com/track/${track.trackId}`;
  const artistLinks = track.artists.map(artist => `[${artist.name}](https://open.spotify.com/artist/${artist.id})`).join(', ');
  const duration = getTrackDuration(track.duration_ms, false);
  const trackNumber = track.album.total_tracks > 1
    ? `\u00B7 Track ${track.track_number} of ${track.album.total_tracks}`
    : '';
  const popularity = `\u00B7 ${track.popularity}% popular`;
  const releaseDate = formatReleaseDate(track.album);

  const fullDescription = (
    `by ${artistLinks}` +
    `\n-# - ${duration} ${trackNumber} ${popularity}` +
    `\n-# - ${releaseDate}`
  ).replace(/[^\S\r\n]+/g, ' ');
  
  const embedColor = track.cover ? await getDominantColor(track.cover) : SPOTIFY_GREEN;
  
  const embed = new EmbedBuilder()
    .setTitle(track.name)
    .setDescription(fullDescription)
    .setColor(embedColor)
    .setURL(spotifyUrl);

  if (track.cover) {
    embed.setThumbnail(track.cover);
  }

  const row = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setLabel('Last.fm')
        .setStyle(ButtonStyle.Link)
        .setURL(getSpotifyTrackLastfmLink(track)),
      new ButtonBuilder()
        .setLabel('Spotify')
        .setStyle(ButtonStyle.Link)
        .setURL(spotifyUrl),
    );

  return { embed, row };
};

/**
 * @param { import('discord.js').Message } message
 * @param { string } command
 * @param { Array<string> } args
 * @returns { Promise<void> }
 */
export const handleCommandWithSpotify = async (message, command, args) => {
  const shouldFallbackToLastfm = (userId, presence) =>
    // isUserSavedAsLastfmUser(userId) && !isUserListeningToSpotify(presence);
    false; // Fallback to last.fm is disabled since now playing requires a last.fm Pro subscription

  try {
    /**
     * @type { Array<{
     * spotify: Awaited<ReturnType<typeof getSpotifyPresence>>;
     * userId?: string;
     * }> }
     */
    const tracks = [];
    const isSelfAsk = isCommandSelfAsk(message, args);
    const isUserRequest = isCommandUserRequest(args);
    const isSpecificSongRequest = isCommandSpecificSongRequest(args);

    if (isSelfAsk) {
      const {user, presence} = message.member;

      if (shouldFallbackToLastfm(user.id, presence)) {
        const lastfmTrack = await searchLastfmTrack(user.id);
        tracks.push({
          spotify: await searchSpotifyTrack(lastfmTrack, true),
        });
      } else {
        tracks.push({
          spotify: await getSpotifyPresence(user, presence, true),
        });
      }
    }

    else if (isUserRequest) {
      const {mentions} = message;
      const filteredMentions = mentions.users.filter((user) => user.id !== mentions.repliedUser?.id);

      if (filteredMentions.size === 0) return;
      if (await checkMaxRequests(message, command, filteredMentions.size, false)) return;

      const users = await Promise.all(
        filteredMentions.map((mention) => getServerUser(message, mention)),
      );

      for (const {user, presence} of users) {
        const userId = user.id;
        if (shouldFallbackToLastfm(userId, presence)) {
          const lastfmTrack = await searchLastfmTrack(userId);
          const spotify = await searchSpotifyTrack(lastfmTrack, true);
          tracks.push({ spotify, userId });
        } else {
          tracks.push({
            spotify: await getSpotifyPresence(user, presence),
            userId,
          });
        }
      }
    }

    else if (isSpecificSongRequest) {
      const requests = args.join(' ').split(', ');
      if (await checkMaxRequests(message, command, requests.length, true)) return;

      for (const request of requests) {
        tracks.push({
          spotify: await searchSpotifyTrack(request),
        });
      }
    }

    const embedsResult = await Promise.all(
      tracks.map(track => {
        if (typeof track.spotify === 'string') return null;
        return createTrackEmbed(track.spotify);
      })
    );
    const trackEmbeds = embedsResult.filter(result => !!result)

    const customEmbedProps = {
      components: trackEmbeds.map(result => result.row),
      embeds: trackEmbeds.map(result => result.embed),
    }

    switch (command) {
      case 's':
      case 'np':
      case 'fm': {
        return await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: tracks.map(t => getTrackMessage(t, { size: 'small' })).join('\n'),
          ...customEmbedProps,
        });
      }

      case 'c':
      case 'cover': {
        if (tracks.some((track) => typeof track === 'string')) {
          return await message.reply({
            flags: [MessageFlags.SuppressNotifications],
            content: 'You can only request the cover of a track currently playing that is not a local file.',
          });
        }

        return await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: tracks[0]?.spotify?.cover,
        });
      }

      case 'bpm': {
        const tracksWithAudioFeatures = await getTracksWithAudioFeatures(message, tracks, 'BPM');

        return await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: tracksWithAudioFeatures.map((track) => (
            track.features
              ? `${getTrackMessage(track)} has a BPM of **${Math.round(track.features.bpm)}**.`
              : `Could not get audio features for ${getEmbeddedTrackText(track.spotify)}.`
          )).join('\n'),
          ...customEmbedProps,
        });
      }

      case 'key': {
        const tracksWithAudioFeatures = await getTracksWithAudioFeatures(message, tracks, 'key');

        return await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: tracksWithAudioFeatures.map((track) => (
            track.features
              ? `${getTrackMessage(track)} is written in **${getPitchClassNotation(track.features.key_int)} (${track.features.camelot})**.`
              : `Could not get audio features for ${getEmbeddedTrackText(track.spotify)}.`
          )).join('\n'),
          ...customEmbedProps,
        });
      }

      case 'info': {
        const tracksWithAudioFeatures = await getTracksWithAudioFeatures(message, tracks, 'info');

        return await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: tracksWithAudioFeatures.map((track) => (
            track.features
              ? `${getTrackMessage(track)}\n\- BPM: **${Math.round(track.features.bpm)}**\n\- Key: **${getPitchClassNotation(track.features.key_int)} (${track.features.camelot})**\n\- Duration: ${getTrackDuration(track.features.duration_ms)}\n\- Time signature: **${track.features.time_signature}/4**`
              : `Could not get audio features for ${getEmbeddedTrackText(track.spotify)}.`
          )).join('\n'),
          ...customEmbedProps,
        });
      }
    }
  } catch (error) {
    console.error(error);
    return await message.reply({
      flags: [MessageFlags.SuppressNotifications],
      content: error.message || 'An unknown error occurred.',
    });
  }
};

/**
 * @param { import('discord.js').Message } message
 * @param { Array<Awaited<ReturnType<typeof getSpotifyPresence>>> } tracks
 * @param { 'BPM' | 'key' | 'info' } feature 
 * @returns { Promise<Array<{
 *   spotify: Awaited<ReturnType<typeof getSpotifyPresence>>;
 *   features: Awaited<ReturnType<typeof getSpotifyTrackAudioFeatures>>[number];
 * }>> }
 */
const getTracksWithAudioFeatures = async (message, tracks, feature) => {
  if (tracks.some((track) => typeof track === 'string')) {
    return await message.reply({
      flags: [MessageFlags.SuppressNotifications],
      content: `You can only request the ${feature} of a track currently playing that is not a local file.`,
    });
  }

  const features = [];
  for (const track of tracks) {
    /**
     * @param {string} message
     * @throws {Error}
     */
    const throwError = (message) => {
      throw new Error(message || `Could not get audio features for ${getEmbeddedTrackText(track.spotify)}.`);
    };

    const trackFeatures = await getSpotifyTrackAudioFeatures(track.spotify);
    if (!trackFeatures) throwError();

    if ('status' in trackFeatures) {
      if (trackFeatures.outcome === 'accepted') {
        const reply = await message.reply({
          flags: [MessageFlags.SuppressNotifications],
          content: `Analyzing ${getEmbeddedTrackText(track.spotify)} for the first time.\nA new message will be sent in once the analysis is complete.`,
        });
        const retry = trackFeatures.retry_after_seconds ?? 30;
        await new Promise((resolve) => setTimeout(resolve, (retry + (retry * 1/3)) * 1000));
        await reply.delete();
        const newTrackFeatures = await getSpotifyTrackAudioFeatures(track.spotify);
        features.push(newTrackFeatures);
      } else {
        throwError(trackFeatures.message);
      }
    } else {
      features.push(trackFeatures);
    }
  }

  return tracks.map((track, index) => ({
    ...track,
    features: features[index],
  }));
};
