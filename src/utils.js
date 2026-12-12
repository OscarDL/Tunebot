/**
 * @param { import('discord.js').Message } message
 * @param { Function } callback
 * @returns { Promise<void> }
 */
export const repeatTypingDuringCommand = async (message, callback) => {
  await message.channel.sendTyping();
  const typingInterval = setInterval(async () => await message.channel.sendTyping(), 9000);
  await callback();
  return clearInterval(typingInterval);
};
const MAX_USER_REQUESTS = 3;
const MAX_SONG_REQUESTS = 10;
const MAX_COVER_REQUESTS = 1;
const MAX_INFO_REQUESTS = 1;

/**
 * @param { { title: string; artists: Array<string>; trackId: string } } details
 * @param { string | undefined } userId
 * @param { string | undefined } textOverride
 * @returns { string }
 */
export const getEmbeddedTrackLink = (details, userId, textOverride) => {
  const {title, artists, trackId} = details;
  const prefix = userId ? `**<@${userId}>**: ` : '';
  const trackText = textOverride ?? `**${title}** by ${artists.join(', ')}`;
  return prefix + `[${trackText}](${`https://open.spotify.com/track/${trackId}`})`;
};

/**
 * @param { import('discord.js').Message } message
 * @param { string } command
 * @param { number } nbRequests
 * @param { boolean } isRequestingSongs
 * @returns { Promise<void | import('discord.js').Message> }
 */
export const checkMaxRequests = async (message, command, nbRequests, isRequestingSongs) => {
  switch (command) {
    case 'cover': {
      if (nbRequests > MAX_COVER_REQUESTS) {
        return await message.reply(`Please ask for ${MAX_COVER_REQUESTS} cover${MAX_COVER_REQUESTS > 1 ? 's' : ''} at most.`);
      }
      break;
    }
    case 'bpm':
    case 'key':
    case 'info': {
      if (nbRequests > MAX_INFO_REQUESTS) {
        return await message.reply(`Please ask for ${MAX_INFO_REQUESTS} info${MAX_INFO_REQUESTS > 1 ? 's' : ''} at most.`);
      }
      break;
    }
    default: {
      const maxRequests = isRequestingSongs ? MAX_SONG_REQUESTS : MAX_USER_REQUESTS;
      if (nbRequests > maxRequests) {
        return await message.reply(`Please ask for ${maxRequests} track${maxRequests > 1 ? 's' : ''} at most.`);
      }
    }
  }
};

export const isCommandSelfAsk = (message, args) =>
  !args || args.length === 0 || (args.length === 1 && args[0] === `<@${message.author.id}>`);
export const isCommandUserRequest = (args) =>
  args && args.length > 0 && args.some(arg => /(.)*<@\d+>(.)*/.test(arg));
export const isCommandSpecificSongRequest = (args) =>
  args && args.length > 0 && args.some(arg => /(.)*<@\d+>(.)*/.test(arg)) === false;
