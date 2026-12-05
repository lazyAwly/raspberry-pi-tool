// Themen-Listen: je Zeile "Interpret - Titel". Wird über „Liste importieren“ in die Bibliothek geholt.
const THEMES = [
  { key: "weihnachten", icon: "🎄", name: "Weihnachten", songs: [
    "Traditional - Stille Nacht", "Traditional - O Tannenbaum", "Traditional - Oh du fröhliche", "Traditional - Leise rieselt der Schnee",
    "Traditional - Ihr Kinderlein kommet", "Traditional - Alle Jahre wieder", "Traditional - Kling Glöckchen", "Traditional - Jingle Bells",
    "Traditional - Silent Night", "Traditional - We Wish You a Merry Christmas", "Traditional - Joy to the World", "Traditional - O Come All Ye Faithful",
    "Wham - Last Christmas", "Mariah Carey - All I Want for Christmas Is You", "Bing Crosby - White Christmas", "Bing Crosby - Let It Snow",
    "Wizzard - I Wish It Could Be Christmas Everyday", "Rolf Zuckowski - In der Weihnachtsbäckerei", "Wham - Do They Know It's Christmas", "Elvis Presley - Blue Christmas"] },
  { key: "geburtstag", icon: "🎂", name: "Geburtstag", songs: [
    "Traditional - Happy Birthday", "Traditional - Hoch soll er leben", "Traditional - Wie schön dass du geboren bist", "Rolf Zuckowski - Wie schön dass du geboren bist",
    "Stevie Wonder - Happy Birthday", "The Beatles - Birthday", "Beatles - Happy Birthday Sweet Sixteen", "Udo Jürgens - Aber bitte mit Sahne", "Marilyn Monroe - Happy Birthday Mr President"] },
  { key: "lagerfeuer", icon: "🔥", name: "Lagerfeuer", songs: [
    "John Denver - Take Me Home Country Roads", "Bob Dylan - Knockin on Heavens Door", "Eric Clapton - Wonderful Tonight", "Simon and Garfunkel - The Sound of Silence",
    "Creedence Clearwater Revival - Have You Ever Seen the Rain", "Bob Marley - No Woman No Cry", "The Beatles - Let It Be", "The Beatles - Hey Jude",
    "Oasis - Wonderwall", "Johnny Cash - Ring of Fire", "Bruce Springsteen - Dancing in the Dark", "Cat Stevens - Wild World", "Toto - Africa", "Hannes Wader - Heute hier morgen dort"] },
  { key: "kinder", icon: "🧸", name: "Kinderlieder", songs: [
    "Traditional - Alle meine Entchen", "Traditional - Hänschen klein", "Traditional - Backe backe Kuchen", "Traditional - Der Mond ist aufgegangen",
    "Traditional - Weißt du wieviel Sternlein stehen", "Traditional - Twinkle Twinkle Little Star", "Traditional - Old MacDonald Had a Farm", "Traditional - Head Shoulders Knees and Toes",
    "Traditional - Im Frühtau zu Berge", "Rolf Zuckowski - Die Affen rasen durch den Wald", "Traditional - Wenn Ihr glücklich seid", "Traditional - Auf der Mauer auf der Lauer"] },
  { key: "hawaii", icon: "🌺", name: "Hawaii und Ukulele-Klassiker", songs: [
    "Israel Kamakawiwoole - Somewhere Over the Rainbow", "Israel Kamakawiwoole - White Sandy Beach", "Jason Mraz - I'm Yours", "The Beach Boys - Aloha Oe",
    "Train - Hey Soul Sister", "Eddie Vedder - Hard Sun", "Bobby McFerrin - Don't Worry Be Happy", "Ben E. King - Stand by Me", "Elvis Presley - Can't Help Falling in Love",
    "Louis Armstrong - What a Wonderful World", "Jack Johnson - Banana Pancakes", "Hawaiian Traditional - Aloha Oe"] },
  { key: "liebe", icon: "❤️", name: "Liebe und Hochzeit", songs: [
    "Elvis Presley - Can't Help Falling in Love", "Ed Sheeran - Perfect", "Christina Perri - A Thousand Years", "John Legend - All of Me",
    "The Beatles - All You Need Is Love", "Ed Sheeran - Thinking Out Loud", "Bruno Mars - Marry You", "Eric Clapton - Wonderful Tonight", "The Beatles - Something",
    "Etta James - At Last", "Bill Withers - Lovely Day", "Tim Bendzko - Nur noch kurz die Welt retten", "Andreas Bourani - Auf anderen Wegen"] },
  { key: "sommer", icon: "☀️", name: "Sommer und Urlaub", songs: [
    "Jack Johnson - Better Together", "Bob Marley - Three Little Birds", "Bob Marley - Is This Love", "The Beach Boys - Kokomo", "Jimmy Buffett - Margaritaville",
    "Pharrell Williams - Happy", "Katrina and the Waves - Walking on Sunshine", "Bill Withers - Ain't No Sunshine", "Paolo Nutini - Pencil Full of Lead", "Wincent Weiss - Feuerwerk", "Mark Forster - Au revoir"] },
  { key: "deutsch", icon: "🇩🇪", name: "Deutsche Hits zum Mitsingen", songs: [
    "Udo Jürgens - Merci Cherie", "Reinhard Mey - Über den Wolken", "Nena - 99 Luftballons", "Die Toten Hosen - Tage wie diese", "Herbert Grönemeyer - Männer",
    "Peter Fox - Alles neu", "Andreas Bourani - Hey", "Silbermond - Das Beste", "Revolverheld - Halt dich an mir fest", "Wise Guys - Jetzt ist Sommer", "Hannes Wader - Heute hier morgen dort", "Rio Reiser - Junimond"] },
];

// Beliebte Songs aller Zeiten (gut mit Ukulele/Gitarre zu spielen), "Interpret - Titel"
const POPULAR = [
  "Israel Kamakawiwo'ole - Somewhere Over the Rainbow", "Ed Sheeran - Perfect", "Ed Sheeran - Shape of You", "Ed Sheeran - Thinking Out Loud",
  "Eric Clapton - Wonderful Tonight", "Eric Clapton - Tears in Heaven", "Bob Marley - Three Little Birds", "Bob Marley - No Woman No Cry",
  "Bob Marley - Redemption Song", "Bob Marley - One Love", "The Beatles - Let It Be", "The Beatles - Hey Jude", "The Beatles - Yesterday",
  "The Beatles - Here Comes the Sun", "The Beatles - Love Me Do", "Oasis - Wonderwall", "Oasis - Don't Look Back in Anger",
  "Bill Withers - Lean on Me", "Bill Withers - Ain't No Sunshine", "Ben E. King - Stand by Me", "Elvis Presley - Can't Help Falling in Love",
  "John Denver - Take Me Home, Country Roads", "Jason Mraz - I'm Yours", "Jason Mraz - I Won't Give Up", "Train - Hey Soul Sister",
  "Leonard Cohen - Hallelujah", "Johnny Cash - Ring of Fire", "Johnny Cash - Hurt", "Simon & Garfunkel - The Sound of Silence",
  "Simon & Garfunkel - Mrs. Robinson", "Bob Dylan - Knockin' on Heaven's Door", "Queen - Don't Stop Me Now", "Queen - Love of My Life",
  "Coldplay - Yellow", "Coldplay - Viva la Vida", "Coldplay - Fix You", "Adele - Someone Like You", "Adele - Make You Feel My Love",
  "Lukas Graham - 7 Years", "Passenger - Let Her Go", "The Lumineers - Ho Hey", "Mumford & Sons - I Will Wait", "Green Day - Good Riddance",
  "Foo Fighters - Everlong", "Nirvana - About a Girl", "Radiohead - Creep", "Fleetwood Mac - Dreams", "Fleetwood Mac - Landslide",
  "Tracy Chapman - Fast Car", "Cat Stevens - Wild World", "Cat Stevens - Father and Son", "Joe Cocker - You Are So Beautiful",
  "Journey - Don't Stop Believin'", "Toto - Africa", "Wham! - Last Christmas", "ABBA - Dancing Queen", "ABBA - Mamma Mia",
  "Peter Fox - Alles neu", "Die Ärzte - Zu spät", "Die Toten Hosen - Tage wie diese", "Herbert Grönemeyer - Mensch",
  "Wolfgang Ambros - Schifoan", "Reinhard Mey - Über den Wolken", "Udo Jürgens - Aber bitte mit Sahne", "Rio Reiser - Junimond",
  "Wir sind Helden - Nur ein Wort", "Revolverheld - Halt dich an mir fest", "Silbermond - Das Beste", "Andreas Bourani - Auf uns",
  "Wincent Weiss - Feuerwerk", "Mark Forster - Au revoir", "Cro - Easy", "Sportfreunde Stiller - 54, 74, 90, 2010",
  "Rainhard Fendrich - I am from Austria", "Nena - 99 Luftballons", "Falco - Rock Me Amadeus", "Hubert von Goisern - Weit weit weg",
]
