/* Splitora scene planner — turns a sentence into a plan the engine can draw.
   The AI model writes a short plan (see reels-plan.js); this file checks it, repairs it, and fills every gap.
   With no model at all it plans the whole script by itself from an Arabic (Egyptian too) and English word list. */
(() => {
  'use strict';
  const SE = window.SE, nrm = (s) => SE.nrm(s);
  // three drawings the open sets lack
  const A = SE.DATA.art;
  if (A && !A.pyramids) {
    A.pyramids = ['<circle cx="101" cy="26" r="13" fill="#fcc21b"/><path fill="#e0a951" d="M88 44 124 106H70z"/><path fill="#b97c33" d="M88 44 124 106H98z"/><path fill="#f2c36f" d="M46 22 94 106H4z"/><path fill="#c98a3c" d="M46 22 94 106H60z"/><path fill="#d79a48" d="M38 36h17l5 9H33zM27 56h38l5 9H22zM15 78h61l5 9H10z" opacity=".45"/><path fill="#d9b46a" d="M0 104h128v12H0z"/>', 0];
    A.fanous = ['<path fill="none" stroke="#8a5a1a" stroke-width="5" d="M50 20a14 14 0 0 1 28 0"/><path fill="#d9a02b" d="M46 24h36l10 18H36z"/><path fill="#b57b17" d="M64 24h18l10 18H64z"/><path fill="#c62828" d="M38 42h17v48H44z"/><path fill="#1565c0" d="M55 42h18v48H55z"/><path fill="#2e7d32" d="M73 42h17l-6 48H73z"/><path fill="#ffe082" d="M64 50c7 9 10 14 10 20a10 10 0 0 1-20 0c0-6 3-11 10-20z"/><path fill="#d9a02b" d="M40 88h48v8H40z"/><path fill="#b57b17" d="M34 96h60v12H34z"/><path fill="#8a5a1a" d="M34 42h60v5H34z"/>', 0];
    A.road = ['<path fill="#7cb342" d="M0 52h128v76H0z"/><path fill="#90caf9" d="M0 8h128v46H0z"/><path fill="#546e7a" d="M54 52h20l44 76H10z"/><path fill="#fff" d="M62 58h4l1 10h-6zM60 76h8l1 14H59zM57 100h14l2 20H55z"/><circle cx="102" cy="26" r="11" fill="#fcc21b"/>', 0];
    Object.assign(SE.DATA.words, { pyramids: ['الأهرامات', 'هرم|اهرام|أهرامات|الهرم', 'pyramids', 'pyramid|giza|egypt|pharaoh'], fanous: ['فانوس رمضان', 'فانوس|رمضان', 'ramadan lantern', 'fanous|ramadan lantern'], road: ['طريق', 'طريق|سكة|شارع|مشوار', 'road', 'road|street|path|way|highway'] });
  }

  /** words people really use -> drawing. The first word list a sentence hits wins. */
  const DICT = `
money-bag فلوس فلوسك مال اموال ثروه غني غنيه اغنياء رزق دخل مرتب راتب ميزانيه تمويل رصيد|money budget salary income wealth cash fund
money-with-wings صرف مصاريف مصروف بيصرف بتصرف خساره خسرت خسر يخسر غالي ديون دين ضاعت|spend expenses loss debt waste expensive
coin جنيه جنيهات قرش عمله ريال درهم دينار دولار تكلفه|coin currency cost
bank ادخار توفير توفر يوفر تحويش تحوش استثمار تستثمر بنك بنوك حساب|bank account
credit-card فيزا بطاقه كارت دفع ادفع اقساط قسط تقسيط|payment pay installments
chart-increasing زياده بيزيد يزيد تزيد بتزيد زاد ارتفع ارتفاع نمو يكبر بيكبر ارباح ربح مكسب مبيعات اداء تطور يتطور|growth increase profit sales rise improve performance
chart-decreasing نزل بينزل ينزل انخفاض بيقل يقل هبوط تراجع ركود|decline decrease drop fall down
bar-chart احصائيات ارقام نسبه بيانات تحليل نتايج نتائج تقرير|statistics data numbers analysis results report
hourglass-not-done وقت الوقت وقتك زمن ساعات انتظار استنى مهله بدري تاخير متاخر متاخره لحظه لحظات|time wait delay late duration
alarm-clock ساعه بصحى بتصحى تصحى بيصحى اصحى صحيت صحيان منبه ميعاد موعد دقيقه دقايق ثانيه ثواني|clock wake minute alarm appointment
spiral-calendar يوم ايام اسبوع شهر سنه سنين جدول خطه خطتك خطط مواعيد نظم تنظيم|day week month year plan schedule date organize
rocket انطلاق انطلق ابدا بدايه بدا تبدا يبدا اسرع سريع بسرعه نطور اطلاق|launch start fast speed boost startup
bullseye هدف هدفك اهداف اهدافك تركيز ركز دقه|goal target focus aim objective
trophy نجاح نجاحك ينجح تنجح ناجح فوز فاز كسب بطل بطوله انجاز حقق تحقق افضل احسن|win success achievement best champion
light-bulb فكره افكار ابداع حل حلول معلومه نصيحه ابتكار|idea solution tip insight creative innovation
brain عقل عقلك مخ مخك دماغ تفكير ذكاء ذاكره ذكي نفسيه|mind intelligence memory smart psychology mental
thinking-face بفكر فكر يفكر محتار حيره سال سالت|wonder confused thinking
red-question-mark سؤال اسئله ليه لماذا ازاي كيف ايه|question why how what
red-heart حب بحب قلب قلبك مشاعر عشق رومانسي|love feelings romance
mobile-phone موبايل موبايلك الموبايل تليفون هاتف تطبيق تطبيقات ابلكيشن فون شاشه سوشيال فيسبوك انستجرام انستا تيكتوك سكرول|phone app smartphone social facebook instagram tiktok screen
speech-balloon رساله رسايل واتساب شات محادثه كلام كومنت تعليق تعليقات بيتكلم اتكلم حوار نقاش راي|message chat comment talk whatsapp conversation
laptop لابتوب كمبيوتر جهاز برنامج برامج سيستم موقع مواقع كود برمجه اونلاين انترنت نت|computer software website code programming online internet program system
robot روبوت الذكاء_الاصطناعي ذكاء_اصطناعي بوت اتمته|robot ai artificial automation bot
film-frames فيديو فيديوهات ريلز ريل مونتاج مقطع مقاطع شريط|video reel reels editing clip footage
clapper-board تصوير فيلم افلام سينما مشهد مشاهد اخراج|movie film scene shooting
movie-camera كاميرا صور مصور يوتيوب قناه قناتك|filming youtube channel recording
studio-microphone صوت صوتك تسجيل بودكاست مايك ميكروفون تعليق_صوتي|voice audio podcast record
megaphone اعلان اعلانات تسويق دعايه انشر نشر اعلن حمله ترويج|marketing advertising ads campaign publish announce promote
thumbs-up لايك اعجاب موافق تمام كويس حلو ممتاز صح|like good great agree approve
bell اشترك اشتركي اشتراك جرس اشعارات الاشعارات تنبيه اشعار اشعارات فعل|subscribe notification alert reminder
busts-in-silhouette ناس الناس عملاء عميل زباين زبون متابعين جمهور مجتمع شباب فريق موظفين اصحاب|people customers clients audience followers team community employees friends
handshake اتفاق شراكه شريك صفقه تعاون ثقه عقد اتفقنا|deal partnership agreement trust cooperation contract
briefcase شغل شغلك عمل وظيفه وظايف مهنه مشروع مشروعك مشاريع بيزنس|work job business career project
office-building شركه شركات مكتب مؤسسه مقر|company office corporation
factory مصنع مصانع انتاج صناعه انتاجيه|industry production manufacturing
convenience-store محل متجر دكان ماركت سوق|store shop market
shopping-cart اشتري يشتري تشتري بتشتري شراء بيشتري تسوق طلبات سوبرماركت|buy purchase shopping ecommerce
label سعر اسعار خصم تخفيض عرض عروض ارخص رخيص|price discount offer sale cheap
wrapped-gift هديه هدايا مفاجاه مجانا مجاني ببلاش بونص|gift free surprise bonus
package طرد منتج منتجات توصيل شحن طلبك اوردر صندوق|product delivery shipping order box
delivery-truck نقل شحنه مندوب|shipment transport logistics
house اساسيات بيت بيتك منزل شقه عقار ايجار سكن|home apartment rent property
family عيله عيلتك اسره اهل اهلك ماما بابا اولاد اولادك|family parents children kids
baby طفل اطفال رضيع بيبي مولود|infant newborn child
girl بنت بنات طفله|girl daughter
boy ولد صبي ابنك|boy son
woman ست ستات امراه سيده مراه انتي|woman lady she
man راجل رجاله رجل شخص واحد انسان|man guy person human
woman-teacher مدرسه معلمه|female teacher
man-teacher مدرس معلم استاذ دكتور_الجامعه|teacher professor instructor
graduation-cap تعليم تعلم اتعلم يتعلم جامعه كليه تخرج شهاده دراسه مذاكره ذاكر|education learn study university degree graduate course
school مدرسة المدرسه فصل حصه|school class classroom
books كتاب كتب قرايه اقرا يقرا مكتبه معرفه علم|book read reading library knowledge
memo اكتب كتابه ملاحظات امتحان واجب ورقه مقال قايمه|write note exam homework list article
beating-heart صحه صحتك صحي صحيه لياقتك|health healthy wellness
health-worker دكتور طبيب دكاتره طبيبه علاج عياده|doctor physician treatment clinic nurse
hospital مستشفى طوارئ|hospital emergency
pill دوا دواء ادويه حبوب فيتامين مسكن|medicine drug vitamin tablet
syringe حقنه تطعيم انسولين|injection vaccine insulin
face-with-thermometer مريض مريضه مرض سخونيه عيان عيانه برد|ill disease fever sick
person-running جري يجري بيجري بتجري اجري رياضه تمرين تمارين نشاط لياقه|exercise running fitness sport training
man-lifting-weights جيم عضلات قوه وزن حديد|gym strength muscles weight
green-salad دايت رجيم اكل_صحي سلطه تخسيس|diet healthy salad
pot-of-food اكل طبخ مطبخ وجبه غدا عشا|food cooking meal kitchen dinner lunch
pizza بيتزا جعان جوع|pizza hungry
hamburger برجر ساندوتش مطعم|burger restaurant fastfood
hot-beverage قهوه شاي كافيه فنجان|coffee cafe
droplet ميه مياه ماء شرب اشرب عطش|water drink thirsty
red-apple تفاح تفاحه فاكهه فواكه|apple fruit
sleeping-face نوم انام نايم بنام ينام سهر ارق راحه ارتاح كسل كسلان بيأجل يؤجل تاجيل بتاجل|sleep rest lazy tired procrastinate insomnia
tired-face تعب تعبان تعبانه ارهاق مرهق مرهقه زهق زهقان ضغط ضغوط توتر قلق متوتر|stress exhausted burnout anxiety pressure
loudly-crying-face عياط بيعيط زعل زعلان حزن حزين اكتئاب|cry sad sadness grief depression
smiling-face-with-smiling-eyes سعاده سعيد فرح مبسوط ابتسامه ضحك فرحان|happy happiness smile joy laugh
angry-face غضب عصبي غضبان عصبيه خناق|angry anger mad
face-screaming-in-fear خوف خايف رعب مرعب خطير|fear scared scary horror
sun شمس صيف حر الصبح صباح نهار|sun summer hot morning sunny
crescent-moon قمر ليل بالليل الليل|moon night
snowflake شتا شتاء ثلج تلج|winter snow cold ice
cloud-with-rain مطر سحاب غيوم|rain cloud weather
fire نار حريقه حرق يحرق دهون حماس ترند|fire burn trend hot fat
high-voltage طاقه كهربا كهرباء شحن قوي|energy electricity power
water-wave بحر النيل نيل نهر موج شاطئ|sea wave ocean
globe-showing-europe-africa العالم عالم ارض الارض دول عالمي كوكب|world earth global planet international
world-map خريطه بلد بلاد دوله مكان اماكن|map country place location
airplane سفر سافر يسافر طياره طيران رحله مطار|travel flight trip airport fly
luggage شنطه حقيبه اجازه مصيف|suitcase vacation holiday
automobile عربيه عربيات سياره سياره سواقه|car drive vehicle
bus اتوبيس مواصلات زحمه|bus transport crowd
road طريق سكه شارع مشوار رحلتك|road street path way journey
pyramids اهرامات هرم الفراعنه مصريين حضاره|pyramids egyptians civilization ancient
fanous رمضان فانوس صيام|ramadan fasting
mosque جامع مسجد اسلام|mosque islam
palms-up-together دعاء دعا ادعي صلاه صلي يا_رب|pray prayer dua
open-book حكايه حكايات قصه قصص روايه|story quran tale novel
seedling زرع زراعه نبته صبر استمر استمراريه عاده عادات|plant habit grow patience consistency seed
deciduous-tree شجره شجر طبيعه بيئه|tree nature environment
key مفتاح سر اسرار السر|key secret
locked امان حمايه خصوصيه باسورد كلمه_سر مقفول|security privacy password protection safe
shield دفاع مناعه ضمان|defense immunity guarantee
warning تحذير خطر انتبه احذر خلي_بالك مشكله مشاكل ازمه|warning danger problem risk crisis
cross-mark غلط خطا ممنوع بلاش اوعى رفض فشل|wrong mistake error no fail refuse
check-mark-button صحيح اكيد انتهى خلصت جاهز مظبوط|correct done ready yes complete
magnifying-glass-tilted-left بحث دور ابحث اكتشف تفاصيل فحص|search find discover details inspect
gear اعدادات تشغيل نظام اله|settings engine mechanism process
hammer-and-wrench ادوات اصلاح صيانه تصليح|tools repair fix maintenance
building-construction بناء ابني يبني مباني تاسيس|build construction foundation
puzzle-piece جزء لغز تكامل قطعه|puzzle piece fit
magnet جذب يجذب بيجذب|attract
balance-scale توازن عدل مقارنه قانون قرار|balance justice law compare decision
glowing-star نجم نجوم مميز تميز|star special excellent
crown ملك ملكه رقم_واحد|king queen royal top
gem-stone جوهره الماس قيمه قيم|diamond value valuable
musical-notes موسيقى اغنيه مزيكا اغاني|music song
artist-palette الوان رسم تصميم فن فنان|design art colors draw
scissors قص يقص بيقص قسم يقسم بيقسم تقسيم|cut split trim divide
newspaper خبر اخبار جرنال|news press
police-car-light شرطه بوليس جريمه حادثه|police crime accident
detective سر غامض لغز محقق تحقيق قضيه|mystery detective investigation case
skull موت مات قتل سم سموم|death dead poison kill
bomb انفجار كارثه|explosion disaster
battery بطاريه|battery
low-battery شحنه خلصت طاقتك فاضي|drained
soccer-ball كوره كره ماتش لاعب ملعب|football soccer match player
video-game لعبه العاب جيم بلايستيشن|game gaming play
teddy-bear لعب دبدوب|toy
cat قطه قط|cat
dog كلب|dog
lion اسد شجاعه شجاع|lion brave courage
elephant فيل ضخم|elephant huge
snail بطيء بطيئه ببطء بطء|slow
turtle سلحفاه|turtle
ant نمله|ant
eagle نسر حريه|eagle freedom
chains قيود سلاسل|chains prison restriction
door باب فرصه فرص|door opportunity chance
stairs سلم خطوه خطوات درجه مراحل مرحله|step stage level ladder
snow-capped-mountain جبل قمه تحدي تحديات صعب صعوبه|mountain peak challenge difficult hard
party-popper احتفال حفله مبروك عيد|party celebration congratulations
bride عروسه فرح جواز زواج|wedding marriage bride
necktie بدله رسمي|suit formal
t-shirt لبس هدوم ملابس|clothes fashion
lipstick ميكاب تجميل جمال بشره|makeup beauty skin
soap نظافه تنظيف|clean hygiene
broom نضف ترتيب|tidy
wastebasket زباله ارمي امسح|trash delete throw
e-mail ايميل بريد|email mail
telephone-receiver اتصل مكالمه كلمني رن|call phonecall
pushpin مهم نقطه ملحوظه|important point note
test-tube تجربه تجارب معمل|experiment lab test
dna جينات وراثه|genes genetics
microscope بكتيريا فيروس خلايا|science scientist virus bacteria cells
satellite فضاء الفضاء قمر_صناعي|space orbit
anatomical-heart ضربات_القلب شرايين|heartbeat cardiac
eyes عين عينك شوف بص نظر مشاهده مشاهدات|see look watch views vision
ear ودن اسمع سمع|hear listen
raised-hand وقف استنى كفايه|stop enough hand
flexed-biceps قدر اقدر تقدر اراده عزيمه مناعه عضلاتك|strong can willpower
shopping-bags رفاهيه خروج خروجات فسحه فسح ترفيه كماليات|luxury leisure
construction-worker عامل عمال بنايين مقاول|builder workers
scientist علماء عالم_اثار باحث باحثين مكتشف|scientist researcher
people-hugging صاحب صاحبي صاحبك اصحاب صحاب صداقه صديق صديقي حضن|friendship hug
person-walking مشي امشي يمشي تمشي بيمشي بتمشي ماشي ماشيه المشي|walking walk
rock حجر احجار حجاره صخر صخره صخور|stone rock
sailboat مركب مراكب فلوكه|sailboat boat
ship سفينه سفن باخره|ship
scroll تاريخ تاريخي قديم قديمه قدماء زمان مخطوطه برديه اسطوره|history ancient legend
coffin قبر مقبره مقابر تابوت مومياء مومياوات دفن|tomb grave mummy
classical-building متحف معبد معابد اثار|museum temple
crossed-swords حرب حروب معركه معارك جيش جيوش قتال غزو|war battle army fight
castle قلعه قصر قصور|castle palace
prince امير الامير|prince
princess اميره الاميره|princess
mage ساحر سحره|wizard
magic-wand سحر سحري السحر|magic
ghost شبح اشباح عفريت عفاريت جن|ghost
crystal-ball مستقبل المستقبل مستقبلك توقع توقعات|future predict
compass بوصله اتجاه توجيه|direction compass
receipt فاتوره فواتير حساب_المطعم|bill invoice
page-facing-up ورق مستند مستندات عقد ملف فايل اوراق|document file paper
file-folder ملفات ارشيف|folder archive
clipboard ليسته قايمه_مهام مهام مهمه|checklist tasks
pencil قلم رصاص|pencil
link رابط لينك لينكات|link url
globe-with-meridians موقع مواقع نت انترنت اونلاين|website web
television تلفزيون تليفزيون التلفزيون مسلسل|tv television
headphone سماعه سماعات|headphones
printer طابعه|printer
dashing-away هوا هواء ريحه تنفس نفس_عميق|air breath
exploding-head صدمه اتصدمت مذهل مش_هتصدق هتتصدم غريب|shock amazing mindblown
yawning-face نعسان بيتاوب|sleepy
bread عيش رغيف خبز فينو مخبز|bread
egg بيض بيضه|egg
glass-of-milk لبن حليب|milk
poultry-leg فراخ فرخه|chicken
cut-of-meat لحمه لحم لحوم كباب|meat
fish سمك سمكه اسماك|fish
cooked-rice رز ارز|rice
cheese-wedge جبنه جبن|cheese
honey-pot عسل|honey
candy حلويات سكر السكر سكريات|sugar sweets
chocolate-bar شوكولاته شيكولاته|chocolate
birthday-cake تورته كيك كيكه عيد_ميلاد|cake birthday
tooth سنان سنانك اسنان ضرس|tooth dentist
bone عضم عظام مفاصل ركبه|bone
lungs رئه رئتين صدر|lungs
person-getting-haircut شعر شعرك حلاق حلاقه|hair barber
person-in-lotus-position استرخاء تامل هدوء اهدى يوجا|calm relax meditation yoga
motorcycle موتوسيكل|motorcycle
bicycle عجله دراجه بسكلته|bicycle
locomotive قطر قطار قطارات|train
metro مترو المترو|metro subway
taxi تاكسي اوبر|taxi uber
fuel-pump بنزين وقود سولار|fuel gas
camel جمل جمال بدو|camel
desert صحرا صحراء رمله رمال|desert sand
farmer فلاح فلاحين مزارع مزارعين|farmer
cook شيف طباخ|chef
mechanic ميكانيكي|mechanic
police-officer ظابط ضابط عسكري|officer cop
firefighter مطافي اطفاء|firefighter
student طالب طلاب طلبه تلميذ|student pupil
technologist مبرمج مبرمجين مطور|programmer developer
artist رسام مصمم مصممين|designer
singer مغني مغنيه مطرب|singer
pilot طيار|pilot
judge قاضي محكمه محامي قضاء|judge court lawyer
astronaut رائد_فضاء رواد_الفضاء|astronaut
ringed-planet كواكب زحل|planet
alien كائنات_فضائيه|alien
old-man جد جدو جدي عجوز|grandfather
old-woman جده تيته ستي|grandmother
pregnant-woman حامل حمل|pregnant
baby-bottle رضاعه بيرضع|bottle
office-worker موظف مدير مديرك رييس|employee manager boss
ring خاتم خطوبه|ring engagement
balloon بالونه بالونات|balloon
umbrella شمسيه|umbrella
thermometer حراره درجه_حراره|temperature
tornado اعصار عاصفه|tornado storm
volcano بركان براكين|volcano
candle شمعه شموع|candle
electric-plug فيشه كهربايي|plug
straight-ruler مقاس قياس طول|measure size
toolbox عده|toolbox
bird عصفور عصافير طير طيور|bird
chicken دجاجه ديك|hen
butterfly فراشه|butterfly
honeybee نحل نحله|bee
fish-cake كفته|
horse حصان خيل|horse
cow بقره بقر جاموسه|cow
monkey قرد قرود|monkey
rabbit ارنب|rabbit
wolf ديب ذئب|wolf
fox تعلب ثعلب|fox
mouse فار فيران|mouse
crocodile تمساح|crocodile
whale حوت|whale
shark قرش سمك_القرش|shark
tree شجره|
four-leaf-clover حظ محظوظ|luck lucky
dove سلام حمامه|peace
folded-hands شكرا امتنان|thanks grateful
broken-heart انفصال خيانه|breakup heartbreak
crying-face دموع بكاء|tears
nerd-face شاطر متفوق عبقري|genius nerd
hundred-points ميه_ميه|perfect
kaaba الكعبه مكه الحج عمره|kaaba hajj
sparkles جديد جديده سر_النجاح|new magic
star تقييم تقييمات|rating review`.trim().split('\n');
  const NAMES = { woman: 'مريم ساره فاطمه منى هدير دينا سلمى ندى رنا هبه شيماء اسماء ايمان ليلى هند ياسمين ايه نورهان', man: 'احمد محمد محمود عمر خالد يوسف مصطفى حسن حسين كريم ابراهيم عمرو طارق سامي ياسر هشام زياد' };
  const AR = new Map(), EN = new Map();
  let ready = false;
  const PRE = ['و', 'ف', 'ب', 'ل', 'ه', 'ك', 'ال', 'لل', 'وه', 'وب', 'وال', 'فال', 'بال', 'كال', 'وبال', 'فبال', 'بت', 'بي', 'هت', 'هي'], SUF = ['ه', 'ي', 'ك', 'ا', 'ت', 'كم', 'هم', 'ها', 'نا', 'ات', 'ين', 'ون', 'ته', 'تك', 'ني'];
  /** possible roots of an Arabic word, the word itself first */
  const forms = (w) => { const o = [w], m = w.match(/^و?(?:ما|م)([تيبن]\S{2,})ش$/); if (m) o.push(m[1], 'ا' + m[1].slice(1)); for (const p of PRE) if (w.startsWith(p) && w.length - p.length >= 3) o.push(w.slice(p.length)); for (const x of o.slice()) for (const s of SUF) if (x.endsWith(s) && x.length - s.length >= 3) { const r = x.slice(0, -s.length); o.push(r); if (/^(ت|تك|ته|ات)$/.test(s)) o.push(r + 'ه'); } return [...new Set(o)]; };
  /** the drawing that fits a word best */
  const lookup = (M, w) => { let b = null, bs = 0; forms(w).forEach((f, k) => { const q = M.get(f); if (!q || (k && q[2])) return; if (k && q[1] < 6 && (f.length < 5 || DULL.test(q[0]))) return; if (!k && q[1] < 2.5) return; const v = q[1] - (k ? 1 + k * 0.01 : 0); if (v > bs) { bs = v; b = q; } }); return b; };
  const DULL = /button|keycap|-tone|japanese|squared|input-|ideograph|clock$|oclock|-thirty|arrow|zodiac|flag|hearts?-suit|suit$|jester|skin|family-|couple|symbol|circled|division|multiply|minus|plus$|infinity|recycling|trade|copyright|registered|sign$|libra|aries|taurus|gemini|cancer|leo$|virgo|scorpio|sagittarius|capricorn|aquarius|pisces|ophiuchus|roman|heavy|curly|wavy|part-alternation|quarter|gibbous|moon-face|new-moon/;
  function index() {
    if (ready) return; ready = true; const W = SE.DATA.words || {};
    const put = (m, k, id, s) => { if (!k || k.length < 2 || !SE.has(id)) return; const c = m.get(k); if (!c || s > c[1]) m.set(k, [id, s]); };
    for (const id of Object.keys(W)) { if (!SE.has(id)) continue; const [a, ak, e, ek] = W[id], d = DULL.test(id) ? 0.4 : 1; put(AR, nrm(a), id, 6 * d); ak.split('|').forEach((k, i) => put(AR, nrm(k), id, (3 - Math.min(2, i * 0.15)) * d - id.length * 0.01)); put(EN, nrm(e), id, 8 * d); put(EN, id.replace(/-/g, ' '), id, 9); ek.split('|').forEach((k, i) => put(EN, nrm(k), id, (3 - Math.min(2, i * 0.15)) * d - id.length * 0.01)); }
    for (const l of DICT) { const i = l.indexOf(' '), id = l.slice(0, i), [ar, en = ''] = l.slice(i + 1).split('|'); ar.split(' ').forEach((k, j) => put(AR, nrm(k.replace(/_/g, ' ')), id, 12 - j * 0.1)); en.split(' ').forEach((k, j) => put(EN, nrm(k), id, 7 - j * 0.1)); }
    for (const id of Object.keys(NAMES)) for (const k of NAMES[id].split(' ')) AR.set(nrm(k), [id, 11, 1]);
    for (const [k, id] of Object.entries({ target: 'bullseye', idea: 'light-bulb', clock: 'alarm-clock', calendar: 'spiral-calendar', phone: 'mobile-phone', computer: 'laptop', money: 'money-bag', coffee: 'hot-beverage', car: 'automobile', earth: 'globe-showing-europe-africa', globe: 'globe-showing-europe-africa', plane: 'airplane', heart: 'red-heart', flower: 'cherry-blossom', plant: 'potted-plant', tree: 'deciduous-tree', lock: 'locked', gift: 'wrapped-gift', microphone: 'studio-microphone', camera: 'camera', hourglass: 'hourglass-not-done', battery: 'battery', envelope: 'envelope', doctor: 'health-worker', people: 'busts-in-silhouette', crowd: 'busts-in-silhouette', team: 'busts-in-silhouette', user: 'bust-in-silhouette', checklist: 'clipboard', check: 'check-mark-button', error: 'cross-mark', cross: 'cross-mark', question: 'red-question-mark', 'magnifying glass': 'magnifying-glass-tilted-left', search: 'magnifying-glass-tilted-left', chart: 'bar-chart', graph: 'chart-increasing', scale: 'balance-scale', scales: 'balance-scale', brain: 'brain', star: 'glowing-star', mountain: 'snow-capped-mountain', city: 'cityscape', building: 'office-building', stairs: 'ladder', step: 'ladder', social: 'mobile-phone', road: 'road', path: 'road' })) if (SE.has(id)) EN.set(k, [id, 20]);
  }
  const ACTS = { think: 'think', thinking: 'think', walk: 'walk', walking: 'walk', run: 'run', running: 'run', talk: 'talk', talking: 'talk', speaking: 'talk', cheer: 'cheer', cheering: 'cheer', happy: 'cheer', celebrate: 'cheer', sad: 'sad', crying: 'sad', tired: 'sad', angry: 'angry', point: 'point', pointing: 'point', phone: 'phone', scared: 'scared', shrug: 'shrug', confused: 'shrug', sit: 'sit', sitting: 'sit', push: 'push', carry: 'carry', shake: 'shake', launch: 'launch', fly: 'fly', flying: 'fly', ring: 'ring', beat: 'beat', bounce: 'bounce', spin: 'spin', fall: 'fall', drive: 'drive', pulse: 'pulse', swim: 'swim', jump: 'hop', hop: 'hop', shine: 'shine', burn: 'flicker', explode: 'boom', float: 'float' };
  /** "Man thinking: walk" -> {id, act}. Any language; null when nothing fits */
  function find(name) {
    index(); let raw = String(name && name.name ? name.name : name && name.id ? name.id : name || '').trim(), act = name && name.act ? ACTS[String(name.act).toLowerCase()] || null : null; const c = raw.match(/^(.*?)\s*[:：(|]\s*([a-z]+)\)?\s*$/i); if (c && ACTS[c[2].toLowerCase()]) { raw = c[1]; act = ACTS[c[2].toLowerCase()]; } const slug = raw.toLowerCase().replace(/[_\s]+/g, '-').replace(/[^a-z0-9-]/g, ''); if (slug && SE.has(slug)) return { id: slug, act }; const k = nrm(raw.replace(/[-_]/g, ' ')); if (!k) return null;
    if (/[\u0600-\u06ff]/.test(k)) { const q = AR.get(k); if (q) return { id: q[0], act }; let b = null; for (const w of k.split(' ')) { const z = lookup(AR, w); if (z && (!b || z[1] > b[1])) b = z; } return b ? { id: b[0], act } : null; }
    const h = EN.get(k) || EN.get(k.replace(/s$/, '')); if (h) return { id: h[0], act }; const T = k.split(' ').filter((w) => w.length > 1 && !/^(a|an|the|of|with|and|in|on|icon|emoji|big|small|red|blue|green|happy|sad|old|young|person|character|cartoon|drawing)$/.test(w)); for (const w of k.split(' ')) if (!act && ACTS[w]) act = ACTS[w]; if (/\b(woman|girl|lady|female|mother)\b/.test(k)) return { id: /teach/.test(k) ? 'woman-teacher' : /girl/.test(k) ? 'girl' : /office|business|work/.test(k) ? 'woman-office-worker' : 'woman', act }; if (/\b(man|guy|male|businessman|father|person)\b/.test(k)) return { id: /teach/.test(k) ? 'man-teacher' : /office|business|work/.test(k) ? 'man-office-worker' : 'man', act };
    { let z = null; for (const w of T) for (const v of [w, w.replace(/s$/, ''), w.replace(/ing$/, '')]) { const q = EN.get(v); if (q && q[1] >= 5 && (!z || q[1] > z[1])) z = q; } if (z && (T.length < 2 || !Object.keys(SE.DATA.words).some((id) => SE.has(id) && !DULL.test(id) && T.every((w) => id.split('-').some((q) => q === w || q === w + 's'))))) return { id: z[0], act }; }
    let best = null, bs = 0; const ids = Object.keys(SE.DATA.words); if (T.length) for (const id of ids) { if (DULL.test(id) || !SE.has(id)) continue; const p = id.split('-'); let s = 0; for (const w of T) if (p.includes(w)) s += 3; else if (p.some((q) => q.startsWith(w) || w.startsWith(q))) s += 1; if (s) { s -= p.length * 0.1; if (s > bs) { bs = s; best = id; } } } if (best && bs >= 1.6) return { id: best, act }; for (const w of T) { const z = EN.get(w) || EN.get(w.replace(/s$/, '')) || EN.get(w.replace(/ing$/, '')); if (z) return { id: z[0], act }; } return null;
  }
  /** drawings a sentence itself speaks of, in order */
  const COMMON = new Set('في من على الى عن مع ده دي دا كل ما لا لو لما بس كان كانت هو هي انت انتي احنا هم اللي الي ان انه انها يا او ثم بعد قبل عشان علشان لكن مش ليس قد لقد هذا هذه ذلك التي الذي فيه فيها منها منه عليه عليها عند عندك عندي حتى كمان جدا اوي خلاص يعني كده كدا زي نفس غير اي ايوه لان هيكون يكون تكون واحد واحده تاني تانيه اكتر اقل حاجه حاجات اخر الاخر اول الاول the a an is are was were to of in on and or for with you your it this that be as at by from have has not but if when'.split(' '));
  // words that start with waw but are not "and + word"
  const WAW = new Set('وقت وقتك وقتها وقته وقتي وقتنا واحد واحده ورا وراك وراه وراها وزن وزنك وصل وصلت وصول وظيفه وظيفتك وظايف ولد ولاد ولادك ولادنا وسط وصفه وصفات وعد وجع وجود وحيد ورد ورده ورق ورقه وش وشك وطن وعي وفر وفاه وقف وقفت ولا واتساب واجب واجبات وجبه وجبات وحده وحش وحشه وسيله وسايل ويب واقع واضح واسع والد والدك والدي ولي وزير وكاله وثيقه وداع وضع وضعك وضوح وحشتني وقوع'.split(' '));
  const isAnd = (w) => { const k = nrm(w); return k.length > 2 && k[0] === 'و' && !WAW.has(k) && !(AR.has(k) && !AR.has(k.slice(1))); };
  const trimW = (w) => String(w).replace(/^[«"“'(\[]+|[.،,!؟?؛;:…»"”')\]]+$/g, '');
  /** a word as a caption under a drawing: no "and", no glued preposition */
  const plain = (w) => { let r = trimW(w); if (isAnd(r)) r = r.slice(1); return r.replace(/^(ب|ف|ك)(?=ال\S{3})/, '').replace(/^لل(?=\S{3})/, 'ال'); };
  const VAGUE = /^[وبف]?(ال)?(يوم|ايام|يومها|يومين|ناس|شخص|واحد|واحده|حد|مره|حياه|حياتك|شهر|شهور|سنه|سنين|اسبوع|جديد|جديده|كلام)$/;
  /** drawings a sentence speaks of: [{id, w: plain word, s: the word as written, v: 1 when it says little}] */
  function drawingsIn(text, n = 3) {
    index(); const out = [], seen = new Set(), O = String(text).split(/\s+/).filter(Boolean), ws = O.map((w) => nrm(w).split(' ').filter(Boolean)[0] || ''); for (let i = 0; i < ws.length && out.length < n; i++) { if (!ws[i]) continue; if (/^(في|ب)$/.test(ws[i]) && /^(ال)?ميه$/.test(ws[i + 1] || '')) { i++; continue; } if (/^بال?ميه$/.test(ws[i])) continue; const two = ws[i + 1] ? `${ws[i]} ${ws[i + 1]}` : '', M = /[\u0600-\u06ff]/.test(ws[i]) ? AR : EN; let h = two && M.get(two), wide = !!h; if (h && DULL.test(h[0])) { h = null; wide = false; } if (!h && !COMMON.has(ws[i]) && ws[i].length > 2) h = lookup(M, ws[i]); if (h && !seen.has(h[0])) { seen.add(h[0]); out.push({ id: h[0], w: ws[i], s: wide ? `${plain(O[i])} ${trimW(O[i + 1])}` : plain(O[i]), v: VAGUE.test(ws[i]) ? 1 : 0, b: /^و?(ب[تين]|ه[تين]|ات)\S{3}/.test(ws[i]) ? 1 : 0, q: h[1], at: i, and: isAnd(O[i]) || (i > 0 && isAnd(O[i - 1]) && COMMON.has(ws[i - 1].slice(1))) }); } } const sure = out.filter((d) => d.q >= 6 && !d.v); return sure.length ? out.filter((d) => d.q >= 6) : out;
  }
  /** the points of a listing sentence: "ابدأ بتلات خطوات: كذا، كذا، كذا" */
  function pointsIn(text) {
    index(); const T = String(text).replace(/[.!…]+\s*$/, ''), m = T.match(/^([^:：]{2,60})[:：]\s*(.+)$/), ord = T.split(/\s+(?=و?(?:أول|اول|أولا|اولا|أولًا|تاني|ثاني|ثانيا|ثانيًا|تالت|ثالث|ثالثا|ثالثًا|رابع|رابعا|رابعًا|واخيرا|وأخيرا|وأخيرًا)(?:\s|$))/); let head = m ? m[1].trim() : '', P = (m ? m[2] : T).split(/\s*[،,؛;\n]\s*|\s+[-–—]\s+/); if (ord.length > 2) { P = ord.slice(/^(و?(أول|اول|أولا|اولا|أولًا))/.test(ord[0]) ? 0 : 1); if (!/^(و?(أول|اول|أولا|اولا|أولًا))/.test(ord[0])) head = ord[0]; P = P.map((x) => x.replace(/^و?(أول|اول|أولا|اولا|أولًا|تاني|ثاني|ثانيا|ثانيًا|تالت|ثالث|ثالثا|ثالثًا|رابع|رابعا|رابعًا|وأخيرا|واخيرا|وأخيرًا)\s*(حاجة|حاجه|خطوة|خطوه|شيء|نقطة)?[\s،,:]*/, '')); }
    P = P.map((x) => x.trim()).filter(Boolean); if (P.length > 1) { const l = P[P.length - 1].split(/\s+(?=و\S)/); if (l.length === 2 && isAnd(l[1].split(/\s+/)[0]) && l[0].split(/\s+/).length < 4) P.splice(-1, 1, ...l); } P = P.map((x) => { const w = x.split(/\s+/); if (isAnd(w[0])) w[0] = w[0].slice(1); return w.map((q, k) => (k === w.length - 1 ? trimW(q) : q)).join(' ').trim(); }).filter((x) => x.length > 1); if (P.length < (m ? 2 : 3) || P.some((x) => x.split(/\s+/).length > 6)) return null; return { head, parts: P.slice(0, 4) };
  }

  // ---------- numbers ----------
  const NUM = { نص: 50, ربع: 25, تلت: 33, عشره: 10, عشرين: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, ثمانين: 80, تسعين: 90, ميه: 100, مايه: 100, ميتين: 200 };
  const FEW = { اتنين: 2, تلات: 3, تلاته: 3, ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, تمن: 8, تمان: 8, تمانيه: 8, ثماني: 8, ثمانيه: 8, تسع: 9, تسعه: 9, عشر: 10, عشره: 10 };
  const UNIT = /^(ساعه|ساعات|دقيقه|دقايق|دقائق|ثانيه|ثواني|ثوان|يوم|ايام|اسبوع|اسابيع|شهر|شهور|اشهر|سنه|سنين|سنوات|عام|اعوام|مره|مرات|كيلو|كيلومتر|كم|متر|طن|جرام|درجه|جنيه|جنيهات|دولار|ريال|درهم|لتر|كوبايه|كوبايات|صفحه|صفحات|شخص|hours?|minutes?|days?|weeks?|months?|years?|times)$/;
  const MANY = { الف: 1e3, الاف: 1e3, مليون: 1e6, ملايين: 1e6, مليار: 1e9, مليارات: 1e9, thousand: 1e3, million: 1e6, billion: 1e9 };
  const TWO = { ساعتين: [2, 'ساعة'], يومين: [2, 'يوم'], شهرين: [2, 'شهر'], سنتين: [2, 'سنة'], دقيقتين: [2, 'دقيقة'], اسبوعين: [2, 'أسبوع'], مرتين: [2, 'مرة'], لترين: [2, 'لتر'], الفين: [2000, ''], مليونين: [2, '', ' مليون'] };
  const toLatin = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/٬/g, ',');
  /** the number a sentence is about: {v, suf, unit, at, len} */
  function number(text) {
    const s = toLatin(text), O = s.split(/\s+/).filter(Boolean), K = O.map((w) => (nrm(w).split(' ').filter(Boolean)[0] || '').replace(/^[وفبل](?=(تلات|ثلاث|اربع|خمس|ست|سبع|تمان|ثمان|تسع|عشر|ميه|الف|الاف|مليون)\S*$)/, '')); const pc = s.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:%|٪|في المية|في الميه|فى المية|بالمية|بالميه|بالمئة|في المائة|percent)/);
    if (pc) { const v = parseFloat(pc[1].replace(/,/g, '')), at = O.findIndex((w) => w.includes(pc[1])); if (isFinite(v)) return { v, suf: '%', at, len: 1 }; }
    const val = (i) => { const d = trimW(O[i]).match(/^(\d[\d,]*(?:\.\d+)?)$/); if (d) return [parseFloat(d[1].replace(/,/g, '')), 1, 1]; const a = FEW[K[i]] ?? NUM[K[i]]; if (a === undefined) return null; const n = K[i + 1]; if (a < 10 && n && /^و/.test(nrm(O[i + 1])) && NUM[n] >= 20 && NUM[n] < 100) return [a + NUM[n], 2, 0]; return [a, 1, 0]; };
    let plainN = null; for (let i = 0; i < O.length; i++) { const two = TWO[nrm(O[i]).replace(/^[وفبل](?=\S{5})/, '')]; const next = (j) => (O[j] && /^[\u0600-\u06ffa-z]/i.test(O[j]) && !COMMON.has(K[j]) ? trimW(O[j]) : ''); if (two) return { v: two[0], suf: two[2] || '', unit: two[1] || next(i + 1), at: i, len: two[1] ? 1 : 2 }; const q = val(i); if (!q) continue; let [v, n, dig] = q, j = i + n; const rest = K.slice(j, j + 2).join(' '); if (/^(في|فى) (ال)?ميه/.test(rest) || /^(بال)?ميه$/.test(K[j] || '') && /ب/.test(O[j] || '')) return { v, suf: '%', at: i, len: n + 2 }; if (/^(نص|ربع|تلت)$/.test(K[i])) continue; let suf = '', got = 0; if (MANY[K[j]]) { got = 1; if (MANY[K[j]] === 1e3) v *= 1000; else suf = MANY[K[j]] === 1e6 ? ' مليون' : ' مليار'; j++; } if (UNIT.test(K[j] || '')) return { v, suf, unit: trimW(O[j]), at: i, len: j + 1 - i }; if (got) return { v, suf, unit: next(j), at: i, len: j + (next(j) ? 1 : 0) - i }; if (dig && !plainN) plainN = v >= 1900 && v <= 2100 ? { v, suf: '', year: 1, at: i, len: 1 } : { v, suf: /^(x|اضعاف|ضعف)$/.test(K[j] || '') ? 'x' : '', unit: v >= 10 ? next(j) : '', at: i, len: 1 }; } return plainN;
  }
  const parseNum = (x) => { if (x === null || x === undefined || x === '') return null; if (typeof x === 'number') return { v: x, suf: '' }; if (typeof x === 'object') return isFinite(+x.v) ? { v: +x.v, suf: String(x.suf || ''), pre: String(x.pre || '') } : null; const s = toLatin(x), m = s.match(/([^\d\-]*)(-?\d[\d,]*(?:\.\d+)?)\s*([^\d]*)/); if (!m) return null; const v = parseFloat(m[2].replace(/,/g, '')); return isFinite(v) ? { v, pre: m[1].trim().slice(0, 3), suf: m[3].trim() ? (m[3].trim()[0] === '%' ? '%' : ' ' + m[3].trim().slice(0, 8)) : '' } : null; };

  // ---------- headline from a sentence ----------
  const LEAD = /^(و|ف)?(لما|لو|عشان|علشان|لان|بس|لكن|كمان|يعني|طيب|خلاص|دلوقتي|هل|ان|انه|بعدين|اصل|اكيد|طبعا|الحقيقه|بصراحه)$/, TAIL = /^(في|من|على|الى|عن|مع|كل|اللي|ان|لو|او|و|ده|دي|اي|غير|زي|بين|قبل|بعد|مش|كان|كانت|لحد|عشان|اتنين|تلات|ثلاث|اربع|خمس|ست|سبع|تمن|تسع|عشر|حوالي|اكتر|طول|خلال|اقل|نفس|اول|اخر|يا|the|a|an|of|to|and|or|in|on|with|for|is|are)$/, JOIN = /^(عشان|علشان|لما|لكن|بس|لان|لو|حتى|ثم|بعدين|بدون|because|but|when|if|so)$/;
  /** a short headline cut where the sentence itself pauses */
  function headline(text, num) {
    index(); let t = String(text).replace(/[«»"“”]/g, '').trim(); const c = t.match(/^([^:：]{2,60})[:：]\s*(.+)$/); if (c) t = /[؟?]/.test(c[2]) || c[1].split(/\s+/).length > 7 ? c[2] : c[1]; if (num && num.suf === '%') t = t.replace(/^(?:و?(?:أكتر|اكتر|حوالي|نسبة|تقريبا)\s+)*(?:من\s+)?\S+\s*(?:%|٪|في المية|في الميه|فى المية|بالمية|بالمئة|في المائة)\s*(?:من\s+)?/, '') || t;
    const parts = t.split(/[!؛،,؟?\n…]+|\.(?!\d)/).map((x) => x.trim()).filter(Boolean); let w = (parts.find((p) => p.split(/\s+/).length > 1) || parts[0] || t).split(/\s+/); while (w.length > 3 && LEAD.test(nrm(w[0]))) w.shift(); if (isAnd(w[0])) w[0] = w[0].slice(1); if (/^(في|فى)$/.test(nrm(w[0])) && nrm(w[1] || '') === 'يوم' && w.length > 4) w = w.slice(/^من$/.test(nrm(w[2])) ? 4 : 2); const n0 = w.length;
    if (w.length > 6) { let e = w.length; for (let i = 2; i < w.length; i++) { const n = nrm(w[i]); if ((isAnd(w[i]) || JOIN.test(n) || (n === 'من' && /^غير$/.test(nrm(w[i + 1] || ''))) || (/^(قبل|بعد)$/.test(n) && nrm(w[i + 1] || '') === 'ما')) && !TAIL.test(nrm(w[i - 1]))) { e = i; break; } } w = w.slice(0, e); } if (w.length > 6) { const hit = drawingsIn(w.join(' '), 5).filter((d) => !d.v).map((d) => d.at), a = hit.length && hit[0] > 3 ? Math.min(hit[0] - 1, w.length - 4) : 0; w = w.slice(a, a + 5); if (a && isAnd(w[0])) w[0] = w[0].slice(1); }
    while (w.length < n0 && w.length > 2 && TAIL.test(nrm(w[w.length - 1]))) w.pop(); if (w.length === 1) w[0] = plain(w[0]); while (w.length > 3 && /^(من|في|على|عن|مع|اللي)$/.test(nrm(w[0]))) w.shift(); let r = w.join(' '); if (/[؟?]\s*$/.test(t) && !/[؟?]/.test(r)) r += '؟'; return r;
  }
  const keyOf = (title, draws = []) => { const w = title.split(/\s+/), n = w.map((x) => nrm(x).split(' ')[0]); for (const d of [...draws.filter((x) => !x.v), ...draws]) { const i = n.indexOf(d.w); if (i >= 0) return w[i]; } return w.filter((x) => !COMMON.has(nrm(x)) && !TAIL.test(nrm(x))).sort((a, b) => b.length - a.length)[0] || w[0] || ''; };

  // ---------- plan without a model ----------
  const has = (t, r) => r.test(t), SPARE = ['check-mark-button', 'glowing-star', 'light-bulb', 'pushpin'], WHO = /(ناس|شخص|عملاء|عميل|زبون|موظف|شباب|طالب|طلاب|مستخدم|متابع|بنات|ستات|رجاله|people|users|customers|students)/, DO = /(اشترك|تابع|لايك|كومنت|شارك|اطلب|اتصل|سجل|حمل|جرب|احجز|زور|ابعت|كلمنا|follow|subscribe|order|download|call|join|share)/;
  const SAID = /^(.*?)(?:^|\s)(?:قال|قالت|قالوا|بيقول|بتقول|سأل|سألت|سال|سالت|رد|ردت|said|asked)(?:\s+(?:له|لها|لهم|لي|نفسه|نفسها|لنفسه|لنفسها|عليه|عليها|الناس|him|her|me))?\s*[:：،,]?\s+(.+)$/;
  const other = (prev, ...ks) => ks.find((k) => k !== prev) || ks[0];
  function guess(text, i, n, prev) {
    const t = ` ${nrm(text)} `, pts = pointsIn(text), num = pts ? null : number(text), pl = SE.placesIn(text), extra = {}, sp = text.match(SAID), sw = sp ? sp[2].split(/\s+/).length : 0, say = sw > 1 && sw < 9 && !pts ? sp[2].replace(/^[«"“]|[»"”.]+$/g, '') : '';
    const q = /[؟?]/.test(text) || has(t, /^ (ليه|لماذا|ازاي|كيف|هل|ايه|مين|امتى|why|how|what) /); let k = null, mood = '', labels = [], D = drawingsIn(text, 7);
    // what to draw: things before actions, and nothing that says little when there is something better
    if (num && num.len) { const E = D.filter((d) => d.at < num.at || d.at >= num.at + num.len); if (E.length) D = E; } if (pl.length) D = D.filter((d) => !SE.placesIn(d.s || '').length); if (say) D = D.filter((d) => d.q >= 6); if (D.some((d) => !d.v)) D = D.filter((d) => !d.v); D = [...D.filter((d) => !d.b), ...D.filter((d) => d.b)]; { const E = D.filter((d) => !/^(thinking-face|red-question-mark)$/.test(d.id)); if (E.length) D = E; }
    if (has(t, / (بيزيد|زاد|زادت|زود|زودت|زودنا|زياده|يزيد|تزيد|بتزيد|هيزيد|ارتفع|ارتفعت|نمو|يكبر|بيكبر|كبرنا|تضاعف|ارباح) /)) mood = 'good'; if (has(t, / (بيقل|نزل|ينزل|بينزل|انخفض|خساره|خسر|بيخسر|يخسر|هبوط|تراجع|ضاع|بيضيع) /)) mood = 'bad'; if (q) mood = 'question';
    const ids = D.map((d) => d.id), both = D.length > 1 && D[1].and && !D[0].v && !D[1].v && Math.abs(D[1].at - D[0].at) < 4, clock = D.find((d) => /clock|hourglass|money|^bus$|taxi|automobile/.test(d.id)), runner = D.find((d) => /running$/.test(d.id));
    if (i === n - 1 && has(t, DO)) { k = 'cta'; const m = text.split(/\s+/).find((w) => DO.test(nrm(w))); extra.button = m ? plain(m) + ' دلوقتي' : 'تابعنا'; D = [D.find((d) => !DO.test(d.w) && !d.v) || { id: 'rocket' }]; }
    else if (pts) {
      labels = pts.parts; k = labels.length > 2 && has(t, / (خطوات|خطوه|مراحل|مرحله|اولا|ثانيا|الاول|اول|steps) /) ? other(prev, 'steps', 'time') : other(prev, 'list', 'time'); const seen = new Set();
      D = labels.map((l, j) => { const c = drawingsIn(l, 5).filter((d) => !seen.has(d.id)), nu = number(l), u = nu && nu.len ? c.filter((d) => d.at < nu.at || d.at >= nu.at + nu.len) : c, e = u.find((d) => !d.v && !d.b && d.q >= 6) || u.find((d) => !d.v && d.q >= 6) || u[0] || { id: SPARE.find((x) => !seen.has(x)) || SPARE[j % 4] }; seen.add(e.id); return { ...e, s: l }; });
    } else if (num && num.suf === '%') k = mood === 'good' || mood === 'bad' ? 'number' : has(t, WHO) ? other(prev, 'swarm', 'donut') : 'donut';
    else if (num && !num.year && (num.v >= 10 || num.suf || num.unit)) { k = 'number'; if (num.unit) extra.unit = num.unit; }
    else if (pl.length) k = 'map';
    else if (say) { k = 'story'; extra.say = say; }
    else if (has(t, / (بلاش|اوعى|ممنوع|غلط|غلطه|الغلط|خطا|كفايه|بطل) /) || /(^|\s)و?(ما|م)[تي]\S+ش([\s،.!]|$)/.test(text)) k = 'wrong';
    else if (has(t, / (بدل|مقابل|مقارنه|versus|vs|الفرق بين) /) || (has(t, / ولا /) && D.length > 1)) { k = 'versus'; if (!has(t, / ولا /)) extra.vs = 'vs'; }
    else if (has(t, / قبل .* بعد /) && D.length) k = 'split';
    else if (clock && runner) { k = other(prev, 'race', 'pair'); D = [clock, runner]; }
    else if (mood === 'good' && !ids.some((x) => /heart|seed/.test(x))) k = other(prev, 'line', 'grow'); else if (mood === 'bad' && has(t, / (بيقل|نزل|ينزل|بينزل|انخفض|هبوط|تراجع) /)) { k = 'line'; extra.trend = 'down'; }
    else if (both && prev !== 'versus') { k = 'versus'; extra.vs = '+'; D = D.slice(0, 2); }
    else if (ids.includes('mobile-phone') && prev !== 'phone') k = 'phone';
    else if (has(t, / (اغلب|معظم|الناس كلها|ملايين|الاف|كتير|most|many) /) && D.length) k = other(prev, 'swarm', 'rain');
    else if (q) k = other(prev, 'question', 'story'); else if (has(t, / (حس|حست|فكر|فكرت|بيفكر|بتفكر|بيحلم|حلم) /) && prev !== 'story') k = 'story';
    else if (has(t, / (بيتحول|يتحول|تحول|اتحول|بقى|بقت|يبقى|هيبقى|هتبقى) /) && D.length > 1) k = 'morph';
    else if (D.length > 2) k = other(prev, ...(i % 2 ? ['steps', 'orbit', 'hero'] : ['orbit', 'steps', 'hero'])); else if (D.length === 2) k = other(prev, ...(i % 3 === 0 ? ['pair', 'orbit'] : i % 3 === 1 ? ['hero', 'pair'] : ['orbit', 'hero'])); else if (D.length === 1) k = other(prev, ...(i % 3 === 0 ? ['hero', 'zoom'] : i % 3 === 1 ? ['zoom', 'hero'] : ['story', 'hero'])); else k = i % 2 ? 'quote' : 'kinetic';
    const show = ['pair', 'versus', 'steps', 'loop', 'race', 'scale', 'time', 'list'].includes(k); let draw = D.map((d) => (show && d.s ? { id: d.id, label: d.s } : { id: d.id })); if (!draw.length) draw = [{ id: { good: 'party-popper', bad: 'warning', question: 'thinking-face' }[mood] || ['sparkles', 'light-bulb', 'glowing-star', 'rocket'][i % 4] }];
    if (k === 'question' || k === 'story') { const p = draw.find((d) => SE.isPerson(d.id)), act = q ? 'think' : 'talk'; if (p) p.act = act; else { if (say && !D.length) draw = []; draw.unshift({ id: /(^|\s)(قالت|سألت|سالت|بتقول|هي|انتي|ردت|حست|فكرت)\s/.test(text) || i % 2 === 0 ? 'woman' : 'man', act }); } } if (k === 'swarm') draw = [{ id: has(t, WHO) ? 'bust-in-silhouette' : draw[0].id }]; if (k === 'wrong' && draw.length > 2) draw.length = 1;
    const title = say && k === 'story' ? '' : pts ? (pts.head ? headline(pts.head) : has(t, / (اول|اولا|الاول) /) ? (labels.length > 2 ? labels.length + ' خطوات' : 'خطوتين') : '') : headline(text, num);
    return { i, text, title, key: title ? keyOf(title, drawingsIn(title, 6)) : '', layout: k, draw: draw.slice(0, 5), labels, num: num ? { v: num.v, suf: num.suf } : null, places: pl.map((p) => p.a2 || p.name), mood, ...extra };
  }

  // ---------- reading the model's answer ----------
  /** every {...} in a text, even if the rest is broken or cut off */
  function objects(s) {
    s = String(s || '').replace(/```[a-z]*|```/gi, ''); const out = []; for (let i = 0; i < s.length; i++) { if (s[i] !== '{') continue; let d = 0, q = false, e = false, j = i; for (; j < s.length; j++) { const c = s[j]; if (e) { e = false; continue; } if (c === '\\') { e = true; continue; } if (c === '"') q = !q; if (q) continue; if (c === '{') d++; else if (c === '}' && --d === 0) break; } if (d !== 0) { continue; } const t = s.slice(i, j + 1); let o = null; for (const f of [(x) => x, (x) => x.replace(/,\s*([}\]])/g, '$1'), (x) => x.replace(/,\s*([}\]])/g, '$1').replace(/'/g, '"').replace(/([{,]\s*)([a-z_]+)\s*:/gi, '$1"$2":')]) { try { o = JSON.parse(f(t)); break; } catch { /* try the next repair */ } } if (o && typeof o === 'object') { const inner = o.scenes || o.plan || o.lines; if (Array.isArray(inner)) out.push(...inner.filter((x) => x && typeof x === 'object')); else if (o.title || o.layout || o.draw) out.push(o); else { continue; } i = j; } } return out;
  }
  const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(/\s*[|,،;]\s*/) : x && typeof x === 'object' ? [x] : []).filter((v) => v !== null && v !== '');
  const clean = (s, n = 60) => String(s ?? '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27bf\ufe0f]/gu, '').replace(/["“”«»*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  /** makes one model plan safe and complete; what is missing comes from the sentence */
  function fix(o, text, i, n, prev) {
    const g = guess(text, i, n, prev); if (!o || typeof o !== 'object') return g; const p = { i, text, mood: clean(o.mood, 20) || g.mood }; let title = clean(o.title, 70); const ar = /[\u0600-\u06ff]/.test(text); if (!title || title.split(' ').length > 8 || (ar && !/[\u0600-\u06ff]/.test(title))) title = g.title; p.title = title; const key = clean(o.key, 30); p.key = key && nrm(title).split(' ').includes(nrm(key).split(' ')[0]) ? key : keyOf(title, drawingsIn(title));
    const raw = list(o.draw ?? o.drawings ?? o.items), D = []; const labs = list(o.labels ?? o.label).map((x) => clean(x && x.text ? x.text : x, 34)); raw.slice(0, 5).forEach((r, k) => { const f = find(r); if (f && !D.some((d) => d.id === f.id)) { const l = r && typeof r === 'object' ? clean(r.label, 30) : ''; if (l) f.label = l; D.push(f); } void k; }); if (!D.length) D.push(...g.draw); p.draw = D; p.labels = labs.filter((l) => l && (!ar || /[\u0600-\u06ff0-9]/.test(l)));
    p.num = parseNum(o.num ?? o.number); const sn = number(text); if (p.num && !sn && !/\d/.test(toLatin(text)) && !Object.keys(NUM).some((w) => nrm(text).includes(w))) p.num = null; if (!p.num && sn) p.num = { v: sn.v, suf: sn.suf };
    const dt = list(o.data).map((d) => { if (typeof d === 'object') { const v = parseNum(d.v ?? d.value); return v ? { l: clean(d.l ?? d.label ?? d.name, 18), v: v.v, suf: v.suf } : null; } const m = String(d).match(/^(.*?)[:=\s]\s*([^:=]+)$/), v = m && parseNum(m[2]); return v ? { l: clean(m[1], 18), v: v.v, suf: v.suf } : null; }).filter(Boolean); if (dt.length > 1) p.data = dt; p.trend = /down|fall|dec|هبوط|نزول/i.test(o.trend || '') ? 'down' : o.trend ? 'up' : g.trend; p.heavy = +o.heavy === 2 ? 2 : 1; if (o.button) p.button = clean(o.button, 24); else if (g.button) p.button = g.button; if (o.vs) p.vs = clean(o.vs, 8); if (o.unit) p.unit = clean(o.unit, 24);
    p.places = list(o.places ?? o.place).map((x) => clean(x, 30)).filter((x) => SE.place(x)); if (!p.places.length) p.places = g.places; let k = String(o.layout || '').toLowerCase().trim(); if (!SE.LAYOUTS.includes(k)) k = g.layout; const nL = p.labels.length, nD = D.length;
    if ((k === 'number' || k === 'donut') && !p.num) k = nD > 1 ? 'pair' : 'hero'; if (k === 'donut' && p.num.suf !== '%') k = 'number'; if (k === 'bars' && !p.data) k = p.num ? 'number' : 'line'; if (k === 'map' && !p.places.length) k = nD > 1 ? 'pair' : 'hero'; if (k === 'chat' && nL < 2) k = 'story'; if (k === 'list' && nL < 2) k = nD > 2 ? 'orbit' : nD > 1 ? 'pair' : 'hero'; if (k === 'stack' && nL < 3) k = nL === 2 ? 'list' : 'hero'; if (k === 'time' && nL < 2) k = nD > 1 ? 'steps' : 'hero'; if (['pair', 'versus', 'morph', 'scale', 'sum', 'race', 'split'].includes(k) && nD < 2) { const e = g.draw.find((d) => d.id !== D[0].id); if (e) D.push(e); else k = 'hero'; } if (k === 'steps' && nD < 2) k = nL > 1 ? 'list' : 'hero'; if (k === 'loop' && nD < 3) k = nD > 1 ? 'pair' : 'hero'; if (k === prev && k !== 'hero' && k !== 'pair') k = nD > 1 ? (prev === 'pair' ? 'versus' : 'pair') : prev === 'hero' ? 'zoom' : 'hero'; p.layout = k;
    if (['pair', 'versus', 'steps', 'scale', 'race', 'split', 'morph', 'hero', 'loop', 'wrong'].includes(k)) D.forEach((d, j) => { if (!d.label && p.labels[j]) d.label = p.labels[j]; }); return p;
  }
  SE.plan = {
    find, drawingsIn, headline, number, guess, objects,
    /** whole script with no model */
    offline: (lines) => { let prev = ''; return lines.map((s, i) => { const p = guess(s, i, lines.length, prev); prev = p.layout; return p; }); },
    /** the model's text for lines[from…] -> plans; anything unusable is planned from the sentence */
    read: (answer, lines, from = 0, total = lines.length, prev0 = '') => { const O = objects(answer), by = new Map(); O.forEach((o, k) => { const n = +(o.i ?? o.n ?? o.scene ?? o.id); by.set(isFinite(n) && n >= 1 ? n - 1 - (n > from + lines.length || from === 0 ? 0 : from) : k, o); }); let prev = prev0, good = 0; const plans = lines.map((s, i) => { const o = by.get(i) || (by.has(i + from) ? by.get(i + from) : null); if (o) good++; const p = fix(o, s, from + i, total, prev); prev = p.layout; return p; }); return { plans, good }; },
    fix,
    /** a different staging of the same sentence; idea = what the creator asked to see */
    another: (text, i, n, old, idea, turn = 1) => { const want = idea ? drawingsIn(idea, 4).map((d) => d.id) : null, g = guess(text, i, n, ''), draw = want && want.length ? want.map((id) => ({ id })) : old && old.draw && old.draw.length ? old.draw : g.draw, nD = draw.length, nL = old && old.labels ? old.labels.length : 0, C = [...(nL > 1 ? ['list', 'stack', 'time', 'chat'] : []), ...(nD > 2 ? ['orbit', 'steps', 'sum', 'loop', 'hero'] : nD > 1 ? ['pair', 'versus', 'morph', 'scale', 'race', 'split', 'story'] : ['hero', 'zoom', 'swarm', 'grow', 'right', 'rain', 'story', 'quote', 'kinetic'])].filter((k) => !old || k !== old.layout); return fix({ ...(old || {}), draw, layout: C[(turn + i) % C.length], num: old && old.num, data: old && old.data }, text, i, n, ''); },
  };
})();
