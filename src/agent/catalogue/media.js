import {
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	paths,
	raw,
	sh,
	text,
	tool,
} from "./kit";

const IM = {
	needs: "magick|convert",
	words: "picture image photo",
	timeout: 300,
};
const FF = { needs: "ffmpeg", timeout: 600 };
const FILE = path("The picture");
const TO = path("New file");
/** ImageMagick 7 or 6. */
const magick = raw("$(command -v magick || command -v convert)");
const identify = raw(
	`$(command -v magick >/dev/null && echo "magick identify" || echo identify)`,
);
/** Alpine's ImageMagick has no letters of its own to write with. */
const font = raw(
	`$(find /usr/share/fonts \\( -name DejaVuSans.ttf -o -name LiberationSans-Regular.ttf \\) 2>/dev/null | head -1 | sed "s/^/-font /")`,
);
const ff = raw("ffmpeg -hide_banner -loglevel warning -nostdin -n");
const image = (toolName, description, params, command, words = "") =>
	tool(toolName, description, params, command, {
		...IM,
		words: `${IM.words} ${words}`,
	});

export default [
	image(
		"image_info",
		"Size, kind and colours of pictures",
		{ paths: paths("Pictures") },
		({ paths }) => sh`${identify} ${paths}`,
		"dimensions",
	),
	image(
		"image_resize",
		"Make a picture smaller or bigger",
		{
			path: FILE,
			to: TO,
			size: name("Like 800x600 to fit in, 50%, or 800x600! exactly"),
		},
		({ path, to, size }) =>
			sh`${magick} ${path} -auto-orient -resize ${size} ${to} && ${identify} ${to}`,
		"scale",
	),
	image(
		"image_convert",
		"Change the kind of a picture, such as PNG to WebP",
		{ path: FILE, to: TO, quality: num("1 to 100", 85) },
		({ path, to, quality }) =>
			sh`${magick} ${path} -auto-orient -quality ${quality} ${to} && ls -l ${path} ${to}`,
		"webp jpg png format",
	),
	image(
		"image_crop",
		"Cut a piece out of a picture",
		{ path: FILE, to: TO, area: name("WIDTHxHEIGHT+LEFT+TOP") },
		({ path, to, area }) =>
			sh`${magick} ${path} -crop ${area} +repage ${to} && ${identify} ${to}`,
	),
	image(
		"image_square",
		"Cut a picture to a square around its middle",
		{ path: FILE, to: TO, size: num("Pixels", 512) },
		({ path, to, size }) =>
			sh`${magick} ${path} -auto-orient -resize ${`${size}x${size}^`} -gravity center -extent ${`${size}x${size}`} ${to} && ${identify} ${to}`,
		"avatar thumbnail",
	),
	image(
		"image_rotate",
		"Turn a picture",
		{ path: FILE, to: TO, degrees: num("Degrees to the right", 90) },
		({ path, to, degrees }) => sh`${magick} ${path} -rotate ${degrees} ${to}`,
	),
	image(
		"image_optimize",
		"Make pictures smaller in bytes and drop what the camera noted, such as the place",
		{ path: FILE, to: TO, quality: num("1 to 100", 80) },
		({ path, to, quality }) =>
			sh`${magick} ${path} -auto-orient -strip -quality ${quality} ${to} && ls -l ${path} ${to}`,
		"compress exif gps",
	),
	image(
		"image_text",
		"Write text on a picture",
		{
			path: FILE,
			to: TO,
			words: text("The text"),
			size: num("Size of the letters", 48),
			color: name("Colour", "white"),
			where: oneOf(["north", "center", "south"], "Where", "south"),
		},
		({ path, to, words, size, color, where }) =>
			sh`${magick} ${path} ${font} -gravity ${where} -fill ${color} -pointsize ${size} -annotate +0+20 ${words.replace(/[\\%@]/g, "\\$&")} ${to}`,
		"caption watermark",
	),
	image(
		"image_blank",
		"A picture of one colour or a gradient, as a placeholder",
		{
			to: TO,
			size: name("Like 1200x630", "1200x630"),
			color: name("Colour, or two as #111-#444", "#1e293b-#0ea5e9"),
		},
		({ to, size, color }) =>
			sh`${magick} -size ${size} ${color.slice(1).includes("-") ? `gradient:${color}` : `xc:${color}`} ${to} && ${identify} ${to}`,
		"placeholder background",
	),
	image(
		"image_join",
		"Put pictures next to or under each other",
		{
			from: paths("Pictures in order"),
			to: TO,
			direction: oneOf(["beside", "below"], "How", "beside"),
		},
		({ from, to, direction }) =>
			sh`${magick} ${from} ${raw(direction === "beside" ? "+append" : "-append")} ${to} && ${identify} ${to}`,
		"sprite montage",
	),
	image(
		"icons_web",
		"Icons of a website and web app from one square picture: favicon.ico, 192, 512 and Apple",
		{ path: FILE, folder: path("Where they go", "public") },
		({ path, folder }) =>
			sh`mkdir -p ${folder} && for s in 192 512; do ${magick} ${path} -resize $s"x"$s ${folder}/icon-$s.png; done && ${magick} ${path} -resize 180x180 ${folder}/apple-touch-icon.png && ${magick} ${path} -define icon:auto-resize=48,32,16 ${folder}/favicon.ico && ls -l ${folder}`,
		"favicon pwa manifest",
	),
	image(
		"icons_android",
		"Launcher icons of an Android app from one square picture",
		{ path: FILE, folder: path("The app's res folder", "app/src/main/res") },
		({ path, folder }) =>
			sh`for p in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do d=${folder}/mipmap-${raw("${p%%:*}")}; s=${raw("${p#*:}")}; mkdir -p "$d" && ${magick} ${path} -resize $s"x"$s "$d/ic_launcher.png" || exit 1; done; ls ${folder}/mipmap-*`,
		"launcher apk",
	),
	tool(
		"qr_code",
		"A QR code as a picture",
		{ content: text("Text or address"), to: path("New PNG file") },
		({ content, to }) =>
			sh`qrencode -s 8 -o ${to} -- ${content} && ls -l ${to}`,
		{ needs: "qrencode" },
	),
	tool(
		"video_info",
		"Length, size and codecs of a video or sound",
		{ path: path("The file") },
		({ path }) =>
			sh`ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate -of default=nw=1 ${path}`,
		{ ...FF, needs: "ffprobe", words: "audio duration" },
	),
	tool(
		"video_convert",
		"A video that every phone and browser plays (H.264)",
		{
			path: path("The video"),
			to: TO,
			height: maybe(num("New height in pixels, like 720")),
			quality: num("18 best to 32 smallest", 23),
		},
		({ path, to, height, quality }) =>
			sh`${ff} -i ${path} -c:v libx264 -preset veryfast -crf ${quality} -pix_fmt yuv420p ${option("-vf", height && `scale=-2:${height}`)} -c:a aac -movflags +faststart ${to} && ls -l ${path} ${to}`,
		{ ...FF, words: "compress mp4" },
	),
	tool(
		"video_cut",
		"A piece of a video or sound",
		{
			path: path("The file"),
			to: TO,
			from: name("Start like 00:00:05", "0"),
			length: num("Seconds"),
		},
		({ path, to, from, length }) =>
			sh`${ff} -ss ${from} -i ${path} -t ${length} ${to} && ls -l ${to}`,
		{ ...FF, words: "trim" },
	),
	tool(
		"video_picture",
		"One picture out of a video",
		{ path: path("The video"), to: TO, at: name("When, like 00:00:03", "0") },
		({ path, to, at }) =>
			sh`${ff} -ss ${at} -i ${path} -frames:v 1 ${to} && ls -l ${to}`,
		{ ...FF, words: "thumbnail frame poster" },
	),
	tool(
		"video_gif",
		"A GIF from a piece of a video",
		{
			path: path("The video"),
			to: TO,
			from: name("Start", "0"),
			length: num("Seconds", 4),
			width: num("Pixels", 480),
		},
		({ path, to, from, length, width }) =>
			sh`${ff} -ss ${from} -t ${length} -i ${path} -vf ${`fps=12,scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`} ${to} && ls -l ${to}`,
		{ ...FF, words: "animation" },
	),
	tool(
		"sound_take",
		"The sound of a video, or another kind of sound file",
		{ path: path("The file"), to: path("New file, like a.mp3") },
		({ path, to }) => sh`${ff} -i ${path} -vn ${to} && ls -l ${to}`,
		{ ...FF, words: "audio extract mp3 convert" },
	),
	tool(
		"pdf_text",
		"The text of a PDF",
		{
			path: path("The PDF"),
			from: num("First page", 1),
			to: num("Last page", 20),
		},
		({ path, from, to }) =>
			sh`pdftotext -layout -f ${from} -l ${to} ${path} - | head -c 30000`,
		{ needs: "pdftotext", reads: true, words: "read document" },
	),
	tool(
		"pdf_info",
		"Pages, title and size of a PDF",
		{ path: path("The PDF") },
		({ path }) => sh`pdfinfo ${path}`,
		{ needs: "pdfinfo", reads: true },
	),
	tool(
		"pdf_pictures",
		"Pages of a PDF as PNG pictures",
		{ path: path("The PDF"), folder: path("Where they go", "pages") },
		({ path, folder }) =>
			sh`mkdir -p ${folder} && pdftoppm -png -r 110 ${path} ${folder}/page && ls ${folder}`,
		{ needs: "pdftoppm", words: "image" },
	),
	tool(
		"markdown_convert",
		"Turn a document into another kind: Markdown, HTML, Word, plain text …",
		{
			path: path("The document"),
			to: path("New file; its ending says the kind"),
		},
		({ path, to }) => sh`pandoc -s ${path} -o ${to} && ls -l ${to}`,
		{ needs: "pandoc", words: "docx html document export" },
	),
];
