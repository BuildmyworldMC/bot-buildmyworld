import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client, Collection, GatewayIntentBits } from 'discord.js';
import { config } from 'dotenv';

import logger from './logger.js';

const env = config().parsed;
const absoluteCurrentDirectoryPath = dirname(fileURLToPath(import.meta.url));

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on('error', (error) => {
	logger.error('Discord client error:', error);
});

client.on('shardError', (error, shardId) => {
	logger.error('A websocket connection encountered an error:', { shardId, error });
});

client.on('shardDisconnect', (closeEvent, shardId) => {
	logger.warn('Discord gateway shard disconnected', {
		shardId,
		closeCode: closeEvent.code
	});
});

client.on('shardReconnecting', (shardId) => {
	logger.warn('Discord gateway shard is reconnecting', { shardId });
});

client.on('shardResume', (shardId, replayedEvents) => {
	logger.info('Discord gateway shard resumed', { shardId, replayedEvents });
});

client.on('shardReady', (shardId, unavailableGuilds) => {
	logger.info('Discord gateway shard is ready', {
		shardId,
		unavailableGuildCount: unavailableGuilds?.size ?? 0,
	});
});

async function startBot() {
	// Register commands
	client.commands = new Collection();
	const commandsPath = join(absoluteCurrentDirectoryPath, 'commands');
	const commandFiles = [];

	readdirSync(commandsPath).forEach(folderName => {
		readdirSync(join(commandsPath, folderName)).forEach(fileName => {
			if (fileName.endsWith('.js')) {
				commandFiles.push(`${folderName}/${fileName}`);
			}
		});
	});

	for (const file of commandFiles) {
		const filePath = join(commandsPath, file);
		const fileUrl = pathToFileURL(filePath).href;
		const commandModule = await import(fileUrl);
		const command = commandModule.default || commandModule;
		client.commands.set(command.data.name, command);
	}

	// Register events
	const eventsPath = join(absoluteCurrentDirectoryPath, 'events');
	const eventFiles = readdirSync(eventsPath).filter(file => file.endsWith('.js'));

	for (const file of eventFiles) {
		const filePath = join(eventsPath, file);
		const fileUrl = pathToFileURL(filePath).href;
		const eventModule = await import(fileUrl);
		const event = eventModule.default || eventModule;
		const executeEvent = async (...args) => {
			try {
				await event.execute(...args);
			} catch (error) {
				logger.error(`Event ${event.name} execution failed`, { error });
			}
		};

		if (event.once) {
			client.once(event.name, executeEvent);
		} else {
			client.on(event.name, executeEvent);
		}
	}

	await client.login(env.BOT_TOKEN);
}

startBot().catch(error => {
	logger.error('Bot startup failed', { error });
	process.exitCode = 1;
});
