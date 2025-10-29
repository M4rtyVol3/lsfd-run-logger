import 'dotenv/config';
import {
  Client, GatewayIntentBits, Partials, EmbedBuilder,
  ButtonBuilder, ButtonStyle, ActionRowBuilder,
  ChannelType, AttachmentBuilder
} from 'discord.js';
import { stringify } from 'csv-stringify/sync';
import db from './db.js';
import { nowISO, fmt, makeIncidentId } from './utils.js';

const TZ = process.env.TIMEZONE || 'Europe/Prague';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

const qIncidentInsert = db.prepare(`INSERT INTO incidents(
  id, seq, created_at, opened_by, type, location, commander, station, vehicles, firefighters,
  used_substances, leaked_substances, injured_count, deceased_count, narrative,
  status, message_id, channel_id, thread_id
) VALUES (@id, @seq, @created_at, @opened_by, @type, @location, @commander, @station, @vehicles, @firefighters,
  @used_substances, @leaked_substances, @injured_count, @deceased_count, @narrative,
  'OPEN', @message_id, @channel_id, @thread_id)`);

const qIncidentByThread   = db.prepare('SELECT * FROM incidents WHERE thread_id = ?');
const qIncidentUpdateStat = db.prepare('UPDATE incidents SET status = ? WHERE id = ?');
const qMilestoneInsert    = db.prepare('INSERT INTO milestones(incident_id, label, at, user_id) VALUES(?,?,?,?)');
const qParticipantInsert  = db.prepare('INSERT OR IGNORE INTO participants(incident_id, user_id, name) VALUES(?,?,?)');

function makeButtons(disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ms_on_scene').setLabel('On Scene').setStyle(ButtonStyle.Primary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('ms_transport').setLabel('Transport').setStyle(ButtonStyle.Secondary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('ms_cleared').setLabel('Cleared').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId('ms_canceled').setLabel('Canceled').setStyle(ButtonStyle.Danger).setDisabled(disabled)
  );
}

function parseParticipants(input) {
  if (!input) return { ids: [], names: [] };
  const ids = Array.from(input.matchAll(/<@!?(\d+)>/g)).map(m => m[1]);
  const names = input.split(/[\n,]/).map(s => s.trim()).filter(Boolean).filter(s => !s.startsWith('<@'));
  return { ids: [...new Set(ids)], names: [...new Set(names)] };
}

import { Events } from 'discord.js'; // přidej k ostatním importům z discord.js

client.once(Events.ClientReady, c => {
  console.log(`✓ Přihlášen jako ${c.user.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  try {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'lsfd') return;
    const sub = interaction.options.getSubcommand();

    if (sub === 'create') {
      const type = interaction.options.getString('typ', true);
      const location = interaction.options.getString('lokalita', true);
      const commander = interaction.options.getString('velitel', true);
      const station = interaction.options.getString('stanice', true);
      const vehicles = interaction.options.getString('vozidla') || '';
      const firefighters = interaction.options.getString('hasici') || '';
      const used_substances = interaction.options.getString('latky_vyuzite') || '';
      const leaked_substances = interaction.options.getString('latky_unikle') || '';
      const injured_count = interaction.options.getInteger('zraneni') ?? 0;
      const deceased_count = interaction.options.getInteger('zemreli') ?? 0;
      const narrative = interaction.options.getString('popis') || '';

      const id = makeIncidentId();
      const seq = parseInt(id.slice(4), 10);
      const created_at = nowISO(TZ);

      const embed = new EmbedBuilder()
        .setTitle(`🚒 LSFD Incident — ${id}`)
        .addFields(
          { name: 'Typ', value: type, inline: true },
          { name: 'Lokalita', value: location, inline: true },
          { name: 'Datum/čas', value: fmt(created_at, TZ), inline: true },
          { name: 'Velitel zásahu', value: commander || '—', inline: true },
          { name: 'Stanice', value: station || '—', inline: true },
          { name: 'Vozidla', value: vehicles || '—', inline: true },
          { name: 'Hasiči', value: firefighters || '—', inline: false },
          { name: 'Použité látky/prostředky', value: used_substances || '—', inline: false },
          { name: 'Uniklé látky', value: leaked_substances || '—', inline: false },
          { name: 'Zranění / Zemřelí', value: `${injured_count} / ${deceased_count}`, inline: true },
          { name: 'Popis', value: narrative || '—', inline: false }
        )
        .setFooter({ text: 'Klikni na tlačítko pro milník' });

      const row = makeButtons(false);
      const channelId = process.env.LOG_CHANNEL_ID || interaction.channelId;
      const channel = await interaction.guild.channels.fetch(channelId);

      const msg = await channel.send({ embeds: [embed], components: [row], allowedMentions: { parse: ['users', 'roles'] } });
      const thread = await msg.startThread({ name: `${id} — ${type} @ ${location}`, autoArchiveDuration: 1440 });

      qIncidentInsert.run({
        id, seq, created_at,
        opened_by: interaction.user.id,
        type, location, commander, station,
        vehicles, firefighters, used_substances, leaked_substances,
        injured_count, deceased_count, narrative,
        status: 'OPEN',
        message_id: msg.id, channel_id: channel.id, thread_id: thread.id
      });

      const { ids, names } = parseParticipants(firefighters);
      for (const uid of ids) qParticipantInsert.run(id, uid, null);
      for (const nm of names) qParticipantInsert.run(id, null, nm);

      await interaction.reply({ content: `Incident **${id}** založen. Vlákno: <#${thread.id}>`, ephemeral: true });
      return;
    }

    if (sub === 'export') {
      const dateStr = interaction.options.getString('date');
      const where = dateStr ? `WHERE date(created_at) = date(?)` : '';
      const rows = db.prepare(`SELECT * FROM incidents ${where} ORDER BY created_at DESC`).all(dateStr);
      const csv = stringify(rows, { header: true });
      const file = new AttachmentBuilder(Buffer.from(csv), { name: `lsfd_incidents${dateStr ? '_' + dateStr : ''}.csv` });
      await interaction.reply({ content: `Nalezeno záznamů: **${rows.length}**`, files: [file], ephemeral: true });
      return;
    }

    if (sub === 'close') {
      if (interaction.channel?.type !== ChannelType.PublicThread) {
        await interaction.reply({ content: 'Tento příkaz použij ve vlákně incidentu.', ephemeral: true });
        return;
      }
      const row = qIncidentByThread.get(interaction.channel.id);
      if (!row) {
        await interaction.reply({ content: 'Incident nenalezen pro toto vlákno.', ephemeral: true });
        return;
      }
      qIncidentUpdateStat.run('CLOSED', row.id);
      await interaction.channel.setArchived(true, 'Incident closed');
      await interaction.reply({ content: `Incident **${row.id}** uzavřen.`, ephemeral: true });
      return;
    }

    if (sub === 'stats_members') {
      const from = interaction.options.getString('od');
      const to = interaction.options.getString('do');
      const topN = interaction.options.getInteger('top') ?? 25;

      const where = [];
      const params = [];
      if (from) { where.push('date(i.created_at) >= date(?)'); params.push(from); }
      if (to)   { where.push('date(i.created_at) <= date(?)'); params.push(to); }
      const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

      const rows = db.prepare(`
        SELECT p.user_id, p.name, COUNT(*) AS runs
        FROM participants p
        JOIN incidents i ON i.id = p.incident_id
        ${whereSql}
        GROUP BY p.user_id, p.name
        ORDER BY runs DESC
        LIMIT ?
      `).all(...params, topN);

      if (!rows.length) {
        await interaction.reply({ content: 'Žádná data pro zadané období.', ephemeral: true });
        return;
      }

      const lines = rows.map((r, i) => {
        const label = r.user_id ? `<@${r.user_id}>` : (r.name || 'Neznámé jméno');
        return `${i + 1}. ${label} — **${r.runs}** výjezdů`;
      });

      const csv = stringify(rows.map(r => ({
        member: r.user_id ? `@${r.user_id}` : r.name,
        runs: r.runs
      })), { header: true });
      const file = new AttachmentBuilder(Buffer.from(csv), { name: `lsfd_stats_members${from ? '_' + from : ''}${to ? '-' + to : ''}.csv` });

      const embed = new EmbedBuilder()
        .setTitle('📊 LSFD – Statistika účasti členů')
        .setDescription(lines.join('\n'))
        .setFooter({ text: `${from || 'za vše'}${to ? ' → ' + to : ''}` });

      await interaction.reply({ embeds: [embed], files: [file], ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }
  } catch (e) {
    console.error(e);
    if (interaction.isRepliable()) try { await interaction.reply({ content: 'Došlo k chybě :(', ephemeral: true }); } catch {}
  }
});

client.login(process.env.DISCORD_TOKEN);

