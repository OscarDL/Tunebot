import { MessageFlags } from 'discord.js';
import { getSpotifyTrack } from '../spotify/search.js';
import { createTrackEmbed } from '../spotify/utils.js';

/**
 * @typedef {Partial<Parameters<typeof import('discord.js').Message.prototype.reply>[0]>} ReplyOptions
 */

/**
 * @param { import('discord.js').Message } message
 * @returns { Promise<import('discord.js').Message | void> }
 */
export const fixEmbeddedLink = async (message) => {
  /** @type { ReplyOptions } */
  const replyContent = {
    content: '',
    flags: [MessageFlags.SuppressNotifications],
    embeds: [],
    components: [],
  };

  // find all instances of a url in the message content
  const urlRegex = /((?:!?)https?:\/\/[^\s]+)/g;
  const urls = message.content.match(urlRegex);
  if (!urls) return;

  // replace each url with an embedded link
  for (const index in urls) {
    const url = urls[index];
    if (url.startsWith('!')) continue;

    const i = urls.length > 1 ? ` ${parseInt(index) + 1}` : '';

    const spotifyMatch = url.match(/https:\/\/(((www\.)?)open\.spotify\.com\/track\/([a-zA-Z0-9]+))/);
    if (spotifyMatch) {
      const trackId = spotifyMatch[4];
      try {
        const track = await getSpotifyTrack(trackId);
        const { embed, buttons } = await createTrackEmbed(track);
        replyContent.embeds.push(embed);
        replyContent.components.push(buttons);
      } catch (error) {
        console.error('Failed to fetch Spotify track:', error);
      }
      continue;
    }

    const instagramMatch = url.match(/https:\/\/(((www\.)?)instagram\.com)/);
    if (instagramMatch) {
      replyContent.content += `[Post embed${i}](${url.replace(instagramMatch[0], 'https://oginstagram.com')})`;
      continue;
    }

    const twitterMatch = url.match(/https:\/\/(((www\.)?)(twitter\.com|x\.com))/);
    if (twitterMatch) {
      replyContent.content += `[Tweet embed${i}](${url.replace(twitterMatch[0], 'https://fxtwitter.com')})`;
      continue;
    }

    const redditMatch = url.match(/https:\/\/(((www\.)?)(reddit\.com)|redd\.it)/);
    if (redditMatch) {
      replyContent.content += `[Reddit embed${i}](${url.replace(redditMatch[0], 'https://vxreddit.com')})`;
      continue;
    }

    if (url.startsWith('https://preview.redd.it')) {
      replyContent.content += `[Reddit embed${i}](${url.replace('https://preview.redd.it', 'https://i.redd.it')})`;
      continue;
    }

    const tiktokMatch = url.match(/https:\/\/((((vx\.)?)|((www\.)?))tiktok\.com)/);
    if (tiktokMatch) {
      replyContent.content += `[TikTok embed${i}](${url.replace(tiktokMatch[0], 'https://kktiktok.com')})`;
      continue;
    }
  }

  if (replyContent.content || replyContent.embeds.length > 0) {
    await message.suppressEmbeds();
    // Replace all instances of '][' with ') — ['
    replyContent.content = replyContent.content.replaceAll(')[', ') \u2014 [');
    // Remove button components if there is more than one embed
    if (replyContent.embeds.length > 1) replyContent.components = [];
    return await message.reply(replyContent);
  }
};
