/**
 * Emoji for notes, each followed by the words that find it. In a file of its own, so it is only
 * fetched when the picker opens.
 */
const LISTS: Array<[label: string, list: string]> = [
  [
    'Smileys',
    `😀 grinning happy smile | 😃 smiling open mouth happy | 😄 smiling open mouth eyes happy | 😁 grinning smiling eyes happy smile | 😆 smiling open mouth tightly-closed eyes happy | 😅 smiling open mouth cold sweat happy |
🤣 rolling floor laughing laugh lol funny | 😂 tears joy laugh lol funny | 🙂 slightly smiling happy | 🙃 upside-down face | 😉 winking face | 😊 smiling eyes happy |
😇 smiling halo happy | 🥰 smiling eyes three hearts happy love | 😍 smiling heart-shaped eyes happy love | 🤩 grinning star eyes happy smile | 😘 throwing kiss | 😗 kissing face |
☺️ smiling happy | 😚 kissing closed eyes | 😙 kissing smiling eyes happy | 🥲 smiling tear happy | 😋 savouring delicious food | 😛 stuck-out tongue |
😜 stuck-out tongue winking eye | 🤪 grinning one large small eye happy smile | 😝 stuck-out tongue tightly-closed eyes | 🤑 money-mouth cash dollar | 🤗 hugging face | 🤭 smiling eyes hand covering mouth happy |
🤫 finger covering closed lips | 🤔 thinking hmm think | 🤐 zipper-mouth face | 🤨 one eyebrow raised | 😐 neutral face | 😑 expressionless face |
😶 without mouth | 😏 smirking face | 😒 unamused face | 🙄 rolling eyes | 😬 grimacing face | 🤥 lying face |
😌 relieved face | 😔 pensive face | 😪 sleepy face | 🤤 drooling face | 😴 sleeping tired zzz | 😷 medical mask |
🤒 thermometer | 🤕 head-bandage | 🤢 nauseated face | 🤮 open mouth vomiting | 🤧 sneezing face | 🥵 overheated face |
🥶 freezing face | 🥴 uneven eyes wavy mouth | 😵 dizzy face | 🤯 shocked exploding head | 🤠 cowboy hat | 🥳 party horn hat |
🥸 disguised face | 😎 smiling sunglasses happy weather sunny | 🤓 nerd face | 🧐 monocle | 😕 confused face | 😟 worried face |
🙁 slightly frowning | ☹️ frowning | 😮 open mouth | 😯 hushed face | 😲 astonished face | 😳 flushed face |
🥺 pleading eyes | 😦 frowning open mouth | 😧 anguished face | 😨 fearful face | 😰 open mouth cold sweat | 😥 disappointed but relieved |
😢 crying sad tears | 😭 loudly crying sad tears | 😱 screaming fear | 😖 confounded face | 😣 persevering face | 😞 disappointed face |
😓 cold sweat | 😩 weary face | 😫 tired face | 🥱 yawning face | 😤 look triumph | 😡 pouting angry mad |
😠 angry mad | 🤬 serious symbols covering mouth | 😈 smiling horns happy | 👿 imp | 💀 skull | ☠️ skull crossbones |
💩 pile poo | 🤡 clown face | 👹 japanese ogre | 👺 japanese goblin | 👻 ghost | 👾 alien monster |
🤖 robot face`,
  ],
  [
    'People',
    `👋 waving hand hello bye hi | 🤚 raised back hand | 🖐️ raised hand fingers splayed | ✋ raised hand | 🖖 raised hand part between middle ring fingers | 🤙 call me hand |
💪 flexed biceps strong muscle | 🦾 mechanical arm | 🖕 reversed hand middle finger extended | ✌️ victory hand | 🤞 hand index middle fingers crossed | 🤟 i love you hand |
🤘 horns | 👈 left pointing backhand index | 👉 right pointing backhand index | 👆 up pointing backhand index | 👇 down pointing backhand index | ☝️ up pointing index |
👍 thumbs up yes ok good like | 👎 thumbs down no bad dislike | ✊ raised fist | 👊 fisted hand | 🤛 left-facing fist | 🤜 right-facing fist |
👏 clapping hands bravo applause | 🙌 person raising both hands celebration | 👐 open hands | 🤲 palms up together | 🤝 handshake deal agree | 🙏 person folded hands thanks please pray |
✍️ writing hand | 💅 nail polish | 🤳 selfie | 💃 dancer | 🕺 man dancing | 👶 baby |
🧒 child | 👦 boy | 👧 girl | 🧑 adult | 👱 person blond hair | 👩 woman |
👨 man | 🧓 older adult | 👴 older man | 👵 older woman | 🧔 bearded person | 👱‍♀️ person blond hair female |
👮 police officer | 👷 construction worker | 💂 guardsman | 🕵️ sleuth or spy | 👩‍⚕️ woman staff aesculapius | 👨‍⚕️ man staff aesculapius |
👩‍🌾 woman ear rice | 👨‍🌾 man ear rice | 👩‍🍳 woman cooking | 👨‍🍳 man cooking | 👩‍🎓 woman graduation cap | 👨‍🎓 man graduation cap |
👩‍🎤 woman microphone | 👨‍🎤 man microphone | 👩‍🏫 woman school | 👨‍🏫 man school | 👩‍🏭 woman factory | 👨‍🏭 man factory |
👩‍💻 woman personal computer laptop work | 👨‍💻 man personal computer laptop work | 👩‍💼 woman briefcase work job business | 👨‍💼 man briefcase work job business | 👩‍🔧 woman wrench fix tool repair | 👨‍🔧 man wrench fix tool repair |
👩‍🔬 woman microscope | 👨‍🔬 man microscope | 👩‍🎨 woman artist palette | 👨‍🎨 man artist palette | 👩‍✈️ woman airplane plane fly travel flight | 👨‍✈️ man airplane plane fly travel flight |
👩‍🚀 woman rocket launch ship | 👨‍🚀 man rocket launch ship | 👩‍🚒 woman fire engine hot | 👨‍🚒 man fire engine hot`,
  ],
  [
    'Animals and nature',
    `🐶 dog pet | 🐱 cat pet | 🐭 mouse face | 🐹 hamster face | 🐰 rabbit face | 🦊 fox face |
🐻 bear face | 🐼 panda face | 🐻‍❄️ bear snowflake cold winter weather | 🐨 koala | 🐯 tiger face | 🦁 lion face |
🐮 cow face | 🐷 pig face | 🐸 frog face | 🐵 monkey password | 🙈 see-no-evil monkey password | 🙉 hear-no-evil monkey password |
🙊 speak-no-evil monkey password | 🐔 chicken | 🐧 penguin | 🐦 bird | 🐤 baby chick | 🦆 duck |
🦅 eagle | 🦉 owl | 🦇 bat | 🐺 wolf face | 🐗 boar | 🐴 horse face |
🦄 unicorn face | 🐝 honeybee | 🐛 bug insect | 🦋 butterfly | 🐌 snail | 🐞 lady beetle |
🐜 ant | 🦟 mosquito | 🦗 cricket | 🦂 scorpion | 🐢 turtle | 🐍 snake |
🦎 lizard | 🦖 t-rex | 🦕 sauropod | 🐙 octopus | 🦑 squid | 🦐 shrimp |
🦞 lobster | 🦀 crab | 🐡 blowfish | 🐟 fish | 🐠 tropical fish | 🐬 dolphin |
🐳 spouting whale angry mad | 🐋 whale | 🦈 shark | 🐊 crocodile | 🐅 tiger | 🐆 leopard |
🦓 zebra face | 🦬 bison | 🦍 gorilla | 🦧 orangutan | 🦣 mammoth | 🐘 elephant |
🦛 hippopotamus | 🦏 rhinoceros | 🐪 dromedary camel | 🐫 bactrian camel | 🦒 giraffe face | 🦘 kangaroo |
🐃 water buffalo | 🐂 ox | 🐄 cow | 🐎 horse | 🐖 pig | 🐏 ram |
🐑 sheep | 🦙 llama | 🐐 goat | 🦌 deer | 🐕 dog pet | 🐩 poodle |
🦮 guide dog pet | 🐈 cat pet | 🦤 dodo | 🦚 peacock | 🦜 parrot | 🦢 swan |
🦩 flamingo | 🕊️ dove peace | 🐇 rabbit | 🦝 raccoon | 🦨 skunk | 🦡 badger |
🦦 otter | 🦥 sloth | 🐁 mouse | 🐀 rat | 🐿️ chipmunk`,
  ],
  [
    'Food',
    `🍎 red apple | 🍐 pear | 🍊 tangerine | 🍋 lemon | 🍌 banana | 🍉 watermelon |
🍇 grapes | 🍓 strawberry | 🫐 blueberries | 🍈 melon | 🍒 cherries | 🍑 peach |
🥭 mango | 🍍 pineapple | 🥥 coconut | 🥝 kiwifruit | 🍅 tomato | 🍆 aubergine |
🥑 avocado | 🥦 broccoli | 🥬 leafy green | 🥒 cucumber | 🌶️ hot pepper | 🫑 bell pepper alert reminder |
🥕 carrot | 🧄 garlic | 🧅 onion | 🥔 potato | 🍠 roasted sweet potato | 🥐 croissant |
🥯 bagel | 🍞 bread | 🥖 baguette bread | 🥨 pretzel | 🧀 cheese wedge | 🥚 egg |
🍳 cooking | 🧈 butter | 🥞 pancakes | 🧇 waffle | 🥓 bacon | 🥩 cut meat |
🍗 poultry leg | 🍖 meat bone | 🌭 hot dog pet | 🍔 hamburger burger food | 🍟 french fries | 🍕 slice pizza food |
🫓 flatbread | 🥪 sandwich | 🥙 stuffed flatbread | 🧆 falafel | 🌮 taco | 🌯 burrito |
🫔 tamale | 🥗 green salad | 🥘 shallow pan food | 🫕 fondue | 🍝 spaghetti | 🍜 steaming bowl |
🍲 pot food | 🍛 curry rice | 🍣 sushi | 🍱 bento box | 🥟 dumpling | 🦪 oyster |
🍤 fried shrimp | 🍙 rice ball | 🍚 cooked rice | 🍘 rice cracker | 🍥 fish cake swirl design | 🥮 moon cake |
🍢 oden | 🧁 cupcake | 🍰 shortcake | 🎂 birthday cake party | 🍮 custard | 🍭 lollipop |
🍬 candy | 🍫 chocolate bar | 🍿 popcorn | 🍩 doughnut | 🍪 cookie | 🌰 chestnut |
🥜 peanuts | 🍯 honey pot | 🧃 beverage box | 🥤 cup straw | 🧋 bubble tea | ☕ hot beverage coffee tea |
🫖 teapot | 🍵 teacup without handle | 🧉 mate drink | 🍺 beer mug drink | 🍻 clinking beer mugs drink | 🥂 clinking glasses |
🍷 wine glass drink | 🫗 pouring liquid | 🥃 tumbler glass | 🍸 cocktail glass | 🍹 tropical drink | 🧊 ice cube |
🥄 spoon | 🍴 fork knife | 🍽️ fork knife plate`,
  ],
  [
    'Travel',
    `🚗 automobile car drive | 🚕 taxi | 🚙 recreational vehicle | 🚌 bus | 🚎 trolleybus | 🏎️ racing car |
🚓 police car | 🚑 ambulance | 🚒 fire engine hot | 🚐 minibus | 🛻 pickup truck | 🚚 delivery truck |
🚛 articulated lorry | 🚜 tractor | 🏍️ racing motorcycle | 🛵 motor scooter | 🚲 bicycle | 🛴 scooter |
🛹 skateboard | 🛼 roller skate | 🚏 bus stop | 🛣️ motorway | 🛤️ railway track | ⛽ fuel pump |
🚨 police cars revolving light | 🚥 horizontal traffic light | 🚦 vertical traffic light | 🛑 octagonal sign | 🏗️ building construction | 🚢 ship |
✈️ airplane plane fly travel flight | 🛩️ small airplane plane fly travel flight | 🛫 airplane departure plane fly travel flight | 🛬 airplane arriving plane fly travel flight | 🪂 parachute | 💺 seat |
🚁 helicopter | 🚟 suspension railway | 🚠 mountain cableway | 🚡 aerial tramway | 🛰️ satellite | 🚀 rocket launch ship |
🛸 flying saucer | 🛶 canoe | ⛵ sailboat | 🚤 speedboat | 🛥️ motor boat | 🛳️ passenger ship |
⛴️ ferry | 🚂 steam locomotive | 🚃 railway car | 🚄 high-speed train | 🚅 high-speed train bullet nose | 🚆 train |
🚇 metro | 🚈 light rail | 🚉 station | 🚊 tram | 🚝 monorail | 🚞 mountain railway |
🗺️ world map | 🧭 compass | ⛰️ mountain | 🌋 volcano | 🗻 mount fuji | 🏕️ camping |
🏖️ beach umbrella rain weather | 🏜️ desert | 🏝️ desert island | 🏞️ national park | 🏟️ stadium | 🏛️ classical building |
🧱 brick | 🏘️ house buildings home | 🏚️ derelict house building home | 🏠 house building home | 🏡 house garden home | 🏢 office building work company |
🏣 japanese post office | 🏤 european post office | 🏥 hospital | 🏦 bank | 🏨 hotel | 🏩 love hotel |
🏪 convenience store | 🏫 school | 🏬 department store | 🏭 factory | 🏯 japanese castle | 🏰 european castle |
🗼 tokyo tower | 🗽 statue liberty | 🗾 silhouette japan | 🎌 crossed flags | 🏳️ waving flag | 🏴 waving flag`,
  ],
  [
    'Activities',
    `⚽ soccer ball football sport | 🏀 basketball hoop | 🏈 american football | ⚾ baseball | 🥎 softball | 🎾 tennis racquet ball |
🏐 volleyball | 🏉 rugby football | 🥏 flying disc | 🎱 billiards | 🪀 yo-yo | 🏓 table tennis paddle ball |
🏸 badminton racquet shuttlecock | 🏒 ice hockey stick puck password | 🥍 lacrosse stick ball | 🏑 field hockey stick ball password | 🏏 cricket bat ball | 🪃 boomerang |
🥅 goal net | ⛳ flag hole | 🪁 kite | 🏹 bow arrow | 🎣 fishing pole fish | 🤿 diving mask |
🥊 boxing glove | 🥋 martial arts uniform | 🎽 running shirt sash | 🛷 sled | ⛸️ ice skate | 🥌 curling stone |
🎿 ski boot | ⛷️ skier | 🏂 snowboarder cold winter weather | 🏋️ weight lifter | 🤼 wrestlers | 🤸 person doing cartwheel |
⛹️ person ball | 🤺 fencer | 🏇 horse racing | 🧘 person lotus position | 🎗️ reminder ribbon | 🎟️ admission tickets |
🎫 ticket | 🎖️ military medal win award | 🏆 trophy win award | 🥇 first place medal win award | 🥈 second place medal win award | 🥉 third place medal win award |
🏅 sports medal win award | 🎪 circus tent | 🤹 juggling | 🎭 performing arts | 🎨 artist palette | 🎬 clapper board |
🎤 microphone | 🎧 headphone | 🎼 musical score | 🎹 musical keyboard password | 🥁 drum drumsticks | 🪘 long drum |
🎷 saxophone | 🎺 trumpet | 🎸 guitar | 🪕 banjo | 🎻 violin | 🎲 game die |
♟️ chess pawn | 🎯 direct hit target goal | 🎳 bowling | 🎮 video game | 🎰 slot machine | 🧩 jigsaw puzzle piece`,
  ],
  [
    'Objects',
    `💡 electric light bulb idea | 🔦 electric torch | 🕯️ candle | 🪔 diya lamp | 📱 mobile phone call cell | 💻 personal computer laptop work |
🖥️ desktop computer | 🖨️ printer | ⌨️ keyboard password | 🖱️ three button mouse | 🖲️ trackball | 💽 minidisc |
💾 floppy disk | 💿 optical disc | 📀 dvd | 📷 camera | 📸 camera flash | 📹 video camera |
🎥 movie camera | 📽️ film projector | 🎞️ film frames | 📞 telephone receiver call phone | ☎️ telephone call phone | 📟 pager |
📠 fax machine | 📺 television | 📻 radio | ⏰ alarm clock time secure private | 🕰️ mantelpiece clock secure private | ⌚ watch time |
📡 satellite antenna | 🔋 battery | 🔌 electric plug | 🗑️ wastebasket | 🛢️ oil drum | 💸 money wings cash dollar |
💵 banknote dollar money cash | 💴 banknote yen money cash dollar | 💶 banknote euro money cash dollar | 💷 banknote pound money cash dollar | 🪙 coin | 💰 money bag cash dollar |
💳 credit card pay money | 💎 gem stone | ⚖️ scales | 🧰 toolbox | 🪛 screwdriver | 🔧 wrench fix tool repair |
🪚 carpentry saw | 🔨 hammer fix tool build | ⛏️ pick | ⚒️ hammer pick fix tool build | 🛠️ hammer wrench fix tool repair build | 🗡️ dagger knife |
⚔️ crossed swords | 🛡️ shield | 🔫 pistol | 🪤 mouse trap | 🪣 bucket | 🔑 key password |
🗝️ old key password | 🔒 lock secure private | 🔓 open lock secure private | 🚪 door | 🪟 window | 🛋️ couch lamp |
🪑 chair | 🚿 shower | 🛁 bathtub | 🧴 lotion bottle | 🪠 plunger | 🧹 broom |
🧺 basket | 🧻 roll paper | 🧼 bar soap | 🫧 bubbles | 🪥 toothbrush | 🧽 sponge |
🪒 razor | 🛒 shopping trolley | 🚬 smoking symbol | 📦 package | 📬 open mailbox raised flag | 📭 open mailbox lowered flag |
📮 postbox | 🏷️ label | 📝 memo note write | 📖 open book`,
  ],
  [
    'Symbols',
    `❤️ heart love | 🧡 orange heart love | 💛 yellow heart love | 💚 green heart love | 💙 blue heart love | 💜 purple heart love |
🖤 heart love | 🤍 heart love | 🤎 brown heart love | 💔 broken heart love | ❣️ heart exclamation mark ornament love important | 💕 two hearts love |
💞 revolving hearts love | 💓 beating heart love | 💗 growing heart love | 💖 sparkling heart love | 💘 heart arrow love | 💝 heart ribbon love |
💟 heart decoration love | ☮️ peace symbol | ✝️ latin cross | ☪️ star crescent | 🕉️ om symbol | ☸️ wheel dharma |
🔯 six pointed star middle dot | 🕎 menorah nine branches | ☯️ yin yang | ☦️ orthodox cross | 🛐 place worship | ⛎ ophiuchus |
♈ aries | ♉ taurus | ♊ gemini | ♋ cancer | ♌ leo | ♍ virgo |
♎ libra | ♏ scorpius | ♐ sagittarius | ♑ capricorn | ♒ aquarius | ♓ pisces |
🔀 twisted rightwards arrows | 🔁 clockwise rightwards leftwards open circle arrows secure private | 🔂 clockwise rightwards leftwards open circle arrows circled one overlay secure private | ▶️ right-pointing triangle | ⏩ right-pointing double triangle | ⏭️ right-pointing double triangle vertical bar |
⏯️ right-pointing triangle double vertical bar | ◀️ left-pointing triangle | ⏪ left-pointing double triangle | ⏮️ left-pointing double triangle vertical bar | 🔼 up-pointing small red triangle | ⏫ up-pointing double triangle |
🔽 down-pointing small red triangle | ⏬ down-pointing double triangle | ⏸️ double vertical bar | ⏹️ square stop | ⏺️ circle record | 🎦 cinema |
🔅 low brightness | 🔆 high brightness | 📶 antenna bars | 📳 vibration mode | 📴 mobile phone off call cell | 📵 no mobile phones call cell |
🔇 speaker cancellation stroke | 🔈 speaker | 🔉 speaker one sound wave | 🔊 speaker three sound waves | 📢 public address loudspeaker announce | 📣 cheering megaphone announce |
🔔 bell alert reminder | 🔕 bell cancellation stroke alert reminder | ✅ check mark done yes ok tick | ❌ cross mark no wrong delete | ❎ negative squared cross mark no wrong delete | 🔴 large red circle |
🟠 large orange circle | 🟡 large yellow circle | 🟢 large green circle | 🔵 large blue circle | 🟣 large purple circle | ⚫ medium circle |
⚪ medium circle | 🟤 large brown circle | 🔺 up-pointing red triangle | 🔻 down-pointing red triangle | 🔷 large blue diamond | 🔶 large orange diamond |
🔹 small blue diamond | 🔸 small orange diamond | 🔲 square button | 🔳 square button | ▪️ small square | ▫️ small square |
◾ medium small square | ◽ medium small square | ◼️ medium square | ◻️ medium square | ⬛ large square | ⬜ large square`,
  ],
  [
    'Work',
    `📊 bar chart graph stats | 📈 chart upwards trend graph stats | 📉 chart downwards trend graph stats | 📋 clipboard | 📌 pushpin pin | 📍 round pushpin pin |
📎 paperclip attach | 🖇️ linked paperclips attach | 📏 straight ruler | 📐 triangular ruler | ✂️ black scissors | 🗃️ card file box |
🗄️ file cabinet | 🗑️ wastebasket | 📁 file folder | 📂 open file folder | 🗂️ card index dividers | 📅 calendar date schedule |
📆 tear-off calendar date schedule | 🗒️ spiral note pad | 🗓️ spiral calendar pad date schedule | 📇 card index | 📦 package | 📫 closed mailbox raised flag |
📪 closed mailbox lowered flag | 📬 open mailbox raised flag | 📭 open mailbox lowered flag | 📮 postbox | 🗳️ ballot box | ✏️ pencil write edit |
✒️ black nib | 🖋️ lower left fountain pen | 🖊️ lower left ballpoint pen | 🖌️ lower left paintbrush | 🖍️ lower left crayon | 📝 memo note write |
💼 briefcase work job business | 🖥️ desktop computer | 💻 personal computer laptop work | ⌨️ keyboard password | 📱 mobile phone call cell | 📞 telephone receiver call phone |
☎️ telephone call phone | 📟 pager | 📠 fax machine | 📡 satellite antenna | 🔭 telescope | 🔬 microscope |
🧫 petri dish | 🧪 test tube | 🧬 dna double helix | 🔍 left-pointing magnifying glass search find | 🔎 right-pointing magnifying glass search find | 💡 electric light bulb idea |
🔦 electric torch | 💰 money bag cash dollar | 💵 banknote dollar money cash | 💴 banknote yen money cash dollar | 💶 banknote euro money cash dollar | 💷 banknote pound money cash dollar |
💸 money wings cash dollar | 💳 credit card pay money | 🧾 receipt invoice bill | ⚖️ scales | 🏦 bank | 🏢 office building work company |
🤝 handshake deal agree | ✅ check mark done yes ok tick | ❎ negative squared cross mark no wrong delete | 🚨 police cars revolving light | ⚠️ warning attention careful | 🔔 bell alert reminder |
🔕 bell cancellation stroke alert reminder | 📢 public address loudspeaker announce | 📣 cheering megaphone announce | 🔑 key password | 🗝️ old key password`,
  ],
];

function read([label, list]: [string, string]) {
  const items = list.split('|').map(item => {
    const [emoji, ...words] = item.trim().split(' ');
    return {emoji, words: words.join(' ')};
  });
  return {items, label};
}
export const EMOJI_GROUPS = LISTS.map(read);
