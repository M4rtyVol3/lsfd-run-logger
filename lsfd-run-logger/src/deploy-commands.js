import 'dotenv/config';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';

const TYPE_CHOICES = [
  { name: 'Požár', value: 'Požár' },
  { name: 'Dopravní nehoda', value: 'Dopravní nehoda' },
  { name: 'Technická pomoc', value: 'Technická pomoc' },
  { name: 'Únik NL', value: 'Únik NL' },
  { name: 'Zdravotnický výjezd', value: 'Zdravotnický výjezd' },
  { name: 'Planý poplach', value: 'Planý poplach' }
];

const cmd = new SlashCommandBuilder()
  .setName('lsfd')
  .setDescription('LSFD Run Logger')
  .addSubcommand(sc => sc
    .setName('create')
    .setDescription('Založit nový výjezd')
    .addStringOption(o => o.setName('typ').setDescription('Typ výjezdu').setRequired(true).addChoices(...TYPE_CHOICES))
    .addStringOption(o => o.setName('lokalita').setDescription('Kde se událost stala').setRequired(true))
    .addStringOption(o => o.setName('velitel').setDescription('Jméno velitele zásahu').setRequired(true))
    .addStringOption(o => o.setName('stanice').setDescription('Název stanice (výjezdová jednotka)').setRequired(true))
    .addStringOption(o => o.setName('vozidla').setDescription('Typy/označení vozidel (např. E12, RA12, BC3)'))
    .addStringOption(o => o.setName('hasici').setDescription('Jména/@mentiony hasičů'))
    .addStringOption(o => o.setName('latky_vyuzite').setDescription('Použité prostředky'))
    .addStringOption(o => o.setName('latky_unikle').setDescription('Uniklé látky'))
    .addIntegerOption(o => o.setName('zraneni').setDescription('Počet zraněných'))
    .addIntegerOption(o => o.setName('zemreli').setDescription('Počet zemřelých'))
    .addStringOption(o => o.setName('popis').setDescription('Popis události'))
  )
  .addSubcommand(sc => sc
    .setName('export')
    .setDescription('Export incidentů do CSV')
    .addStringOption(o => o.setName('date').setDescription('YYYY-MM-DD (volitelné)'))
  )
  .addSubcommand(sc => sc
    .setName('close')
    .setDescription('Uzavřít incident ve vlákně')
  )
  .addSubcommand(sc => sc
    .setName('stats_members')
    .setDescription('Statistika členů podle počtu výjezdů')
    .addStringOption(o => o.setName('od').setDescription('Datum od (YYYY-MM-DD)'))
    .addStringOption(o => o.setName('do').setDescription('Datum do (YYYY-MM-DD)'))
    .addIntegerOption(o => o.setName('top').setDescription('Kolik zobrazit (default 25)'))
  );

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

try {
  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: [cmd.toJSON()] }
  );
  console.log('✓ Slash commands nasazeny');
} catch (e) {
  console.error('Deploy selhal:', e);
  process.exit(1);
}
