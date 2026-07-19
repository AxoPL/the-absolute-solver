














const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.send('Absolute Solver is running 24/7!');
});

app.listen(port, () => {
  console.log(`Web server listening on port ${port}`);
});

const { Client, GatewayIntentBits, ApplicationCommandOptionType } = require('discord.js');
const Database = require('better-sqlite3');
const { CronJob } = require('cron');
require('dotenv').config();

const db = new Database('warnings.db');
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

db.prepare(`
  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    tier INTEGER NOT NULL,
    timestamp INTEGER NOT NULL
  )
`).run();

client.once('ready', async () => {
    console.log(`🤖 The Absolute Solver  is online as ${client.user.tag}`);

    const commandData = {
        name: 'warn',
        description: 'Issues a specific warning tier to a user manually.',
        options: [
            {
                name: 'user',
                type: ApplicationCommandOptionType.User,
                description: 'The user to warn',
                required: true,
            },
            {
                name: 'tier',
                type: ApplicationCommandOptionType.Integer,
                description: 'Select the tier level for this infraction',
                required: true,
                choices: [
                    { name: 'Tier 1: Verbal Warning', value: 1 },
                    { name: 'Tier 2: 1-Hour Timeout', value: 2 },
                    { name: 'Tier 3: 6-Hour Timeout', value: 3 },
                    { name: 'Tier 4: 12-Hour Timeout', value: 4 },
                    { name: 'Tier 5: Ban (Appealable or Unappealable)', value: 5 }
                ]
            },
            {
                name: 'reason',
                type: ApplicationCommandOptionType.String,
                description: 'Reason for this tier action',
                required: false,
            }
        ],
    };

    await client.application.commands.set([commandData]);
    console.log('✅ Global slash command updated.');
});

// 🕒 AUTO-CLEARING TIMER (Runs every hour)
const expiryJob = new CronJob('0 * * * *', () => {
    const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
    const result = db.prepare('DELETE FROM warnings WHERE timestamp < ?').run(thirtyDaysAgo);
    if (result.changes > 0) {
        console.log(`🧹 Cleanup: Removed ${result.changes} warnings older than 30 days.`);
    }
});
expiryJob.start();

// 🛠️ COMMAND HANDLER
client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'warn') return;

    if (!interaction.member.permissions.has('ModerateMembers')) {
        return interaction.reply({ content: '❌ You do not have permission to moderate members.', ephemeral: true });
    }

    const targetUser = interaction.options.getUser('user');
    const selectedTier = interaction.options.getInteger('tier');
    const reason = interaction.options.getString('reason') || 'No reason specified';
    
    const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (!targetMember) {
        return interaction.reply({ content: '❌ User could not be found in this server.', ephemeral: true });
    }

    // Save infraction to database profile
    db.prepare('INSERT INTO warnings (user_id, guild_id, tier, timestamp) VALUES (?, ?, ?, ?)')
      .run(targetUser.id, interaction.guildId, selectedTier, Date.now());

    const activeWarns = db.prepare('SELECT COUNT(*) as count FROM warnings WHERE user_id = ? AND guild_id = ?')
                          .get(targetUser.id, interaction.guildId);

    let executionText = '';

    try {
        switch (selectedTier) {
            case 1:
                executionText = `**Tier 1 Action:** Verbal Warning logged. (Further infractions will result in an official warning/timeout).`;
                break;
            case 2:
                // 1 hour in milliseconds
                await targetMember.timeout(1 * 60 * 60 * 1000, `Solver TD Tier 2: ${reason}`);
                executionText = `**Tier 2 Action:** 1-Hour Timeout applied.`;
                break;
            case 3:
                // 6 hours in milliseconds
                await targetMember.timeout(6 * 60 * 60 * 1000, `Solver TD Tier 3: ${reason}`);
                executionText = `**Tier 3 Action:** 6-Hour Timeout applied.`;
                break;
            case 4:
                // 12 hours in milliseconds
                await targetMember.timeout(12 * 60 * 60 * 1000, `Solver TD Tier 4: ${reason}`);
                executionText = `**Tier 4 Action:** 12-Hour Timeout applied.`;
                break;
            case 5:
                await targetMember.ban({ reason: `Solver TD Tier 5: ${reason}` });
                executionText = `**Tier 5 Action:** Member has been Banned. (Staff can determine if this is appealable).`;
                break;
        }

        await interaction.reply({
            content: `⚠️ **[SThe Absolute Solver Warn System]** ${targetUser} has been issued a **Tier ${selectedTier}** warning.\n📝 **Reason:** *${reason}*\n⚡ ${executionText}\n*(Total active infractions this month: ${activeWarns.count})*`
        });

    } catch (error) {
        console.error(error);
        await interaction.reply({ 
            content: `⚠️ Warning tier logged, but I couldn't execute the timeout/ban action. Check my role placement in Server Settings!`, 
            ephemeral: true 
        });
    }
});

client.login(process.env.DISCORD_TOKEN);
