/**
 * @param { import('discord.js').Message } message
 * @returns { Promise<import('discord.js').Message | void> }
 */
export const fixEmbeddedLink = async (message) => {
  let reply = '';

  // find all instances of a url in the message content
  const urlRegex = /((?:!?)https?:\/\/[^\s]+)/g;
  const urls = message.content.match(urlRegex);
  if (!urls) return;

  const baseUrl = (url, i = '') => `[Link${i}](${url})`;

  // replace each url with an embedded link
  for (const index in urls) {
    const url = urls[index];
    if (url.startsWith('!')) continue;

    const i = urls.length > 1 ? ` ${parseInt(index) + 1}` : '';

    const spotifyMatch = url.match(/https:\/\/(((www\.)?)open\.spotify\.com)/);
    if (spotifyMatch) {
      reply += `[Track embed${i}](${url.replace(spotifyMatch[0], 'https://open.fixspotify.com')})`;
      continue;
    }

    const instagramMatch = url.match(/https:\/\/(((www\.)?)instagram\.com)/);
    if (instagramMatch) {
      reply += `[Post embed${i}](${url.replace(instagramMatch[0], 'https://oginstagram.com')})`;
      continue;
    }

    const twitterMatch = url.match(/https:\/\/(((www\.)?)(twitter\.com|x\.com))/);
    if (twitterMatch) {
      reply += `[Tweet embed${i}](${url.replace(twitterMatch[0], 'https://fxtwitter.com')})`;
      continue;
    }

    const redditMatch = url.match(/https:\/\/(((www\.)?)(reddit\.com)|redd\.it)/);
    if (redditMatch) {
      reply += `[Reddit embed${i}](${url.replace(redditMatch[0], 'https://vxreddit.com')})`;
      continue;
    }

    if (url.startsWith('https://preview.redd.it')) {
      reply += `[Reddit embed${i}](${url.replace('https://preview.redd.it', 'https://i.redd.it')})`;
      continue;
    }

    const tiktokMatch = url.match(/https:\/\/((((vx\.)?)|((www\.)?))tiktok\.com)/);
    if (tiktokMatch) {
      reply += `[TikTok embed${i}](${url.replace(tiktokMatch[0], 'https://kktiktok.com')})`;
      continue;
    }

    reply += baseUrl(url, i);
  }

  // Only suppress embeds and send fix if URLs were actually changed
  if (reply && reply !== urls.map((url, index) => {
    const i = urls.length > 1 ? ' ' + (index + 1) : '';
    return baseUrl(url, i);
  }).join('')) {
    await message.suppressEmbeds();
    return await message.reply(reply.replaceAll(')[', ') \u2014 ['));
  }
};
