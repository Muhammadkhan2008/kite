import {
	flag,
	maybe,
	name,
	names,
	num,
	oneOf,
	option,
	path,
	raw,
	sh,
	shell,
	text,
	tool,
} from "./kit";

/** A user who is not in the group "docker" yet needs sudo. */
const D = raw(
	"$(docker info >/dev/null 2>&1 && echo docker || echo sudo -n docker)",
);
const ONE = name("Name or id of the container");
const docker = (toolName, description, params, command, options) =>
	tool(toolName, description, params, command, {
		on: "vm",
		needs: "docker",
		timeout: 600,
		words: "container",
		...options,
	});
const compose = (toolName, description, params, command) =>
	docker(
		toolName,
		description,
		{ ...params, folder: path("Folder with compose.yaml", ".") },
		(args) => sh`cd ${args.folder} && ${command(args)}`,
		{ words: "container docker-compose" },
	);

export default [
	docker(
		"docker_info",
		"Version of Docker and what it holds",
		{},
		() => sh`${D} version --format '{{.Server.Version}}' && ${D} system df`,
	),
	docker(
		"docker_list",
		"Containers",
		{ all: maybe(flag("Also the ones that stopped")) },
		({ all }) =>
			sh`${D} ps ${option("-a", all)} --format ${"table {{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.Ports}}"}`,
		{ words: "container ps" },
	),
	docker(
		"docker_run",
		"Start a new container in the background",
		{
			image: name("Image, like nginx:alpine"),
			called: name("Name for it"),
			ports: maybe(names("Like 8080:80")),
			env: maybe({
				...names("x"),
				kind: "lines",
				description: "Lines like NAME=value",
			}),
			volumes: maybe(names("Like data:/var/lib/data")),
			restart: oneOf(
				["no", "unless-stopped", "always"],
				"Start again by itself",
				"unless-stopped",
			),
			command: maybe(
				shell("Command instead of the image's own, as in a shell"),
			),
		},
		(args) =>
			sh`${D} run -d --name ${args.called} --restart ${args.restart} ${many("-p", args.ports)} ${many("-e", args.env)} ${many("-v", args.volumes)} ${args.image} ${raw(args.command || "")} && sleep 1 && ${D} logs --tail 20 ${args.called} 2>&1`,
		{ words: "container create" },
	),
	docker(
		"docker_stop",
		"Stop a container",
		{ container: ONE },
		({ container }) => sh`${D} stop ${container}`,
	),
	docker(
		"docker_start",
		"Start a container that stopped",
		{ container: ONE },
		({ container }) => sh`${D} start ${container}`,
	),
	docker(
		"docker_restart",
		"Restart a container",
		{ container: ONE },
		({ container }) => sh`${D} restart ${container}`,
	),
	docker(
		"docker_remove",
		"Delete a container. Its volumes stay",
		{ container: ONE, force: maybe(flag("Also while it runs")) },
		({ container, force }) => sh`${D} rm ${option("-f", force)} ${container}`,
		{ words: "container delete" },
	),
	docker(
		"docker_logs",
		"What a container wrote",
		{ container: ONE, lines: num("How many", 100) },
		({ container, lines }) => sh`${D} logs --tail ${lines} ${container} 2>&1`,
	),
	docker(
		"docker_exec",
		"Run a command inside a container",
		{ container: ONE, command: text("The command, as in a shell") },
		({ container, command }) => sh`${D} exec ${container} sh -c ${command}`,
		{ words: "container shell" },
	),
	docker(
		"docker_inspect",
		"All settings of a container or an image",
		{ container: ONE },
		({ container }) => sh`${D} inspect ${container}`,
	),
	docker(
		"docker_health",
		"State, restarts and health of a container",
		{ container: ONE },
		({ container }) =>
			sh`${D} inspect --format ${"{{.State.Status}}, exit code {{.State.ExitCode}}, restarts {{.RestartCount}}{{if .State.Health}}, health {{.State.Health.Status}}{{end}}{{if .State.OOMKilled}}, out of memory{{end}}"} ${container}`,
	),
	docker(
		"docker_stats",
		"Processor and memory of each container",
		{},
		() => sh`${D} stats --no-stream`,
	),
	docker(
		"docker_top",
		"Programs inside a container",
		{ container: ONE },
		({ container }) => sh`${D} top ${container}`,
	),
	docker(
		"docker_copy",
		"Copy files into a container or out of it",
		{
			from: name("Path, or container:path"),
			to: name("Path, or container:path"),
		},
		({ from, to }) => sh`${D} cp ${from} ${to}`,
	),
	docker(
		"docker_build",
		"Build an image from a Dockerfile",
		{
			tag: name("Name for it, like shop:1"),
			folder: path("Folder with the Dockerfile", "."),
			file: maybe(path("Another Dockerfile")),
		},
		({ tag, folder, file }) =>
			sh`${D} build -t ${tag} ${option("-f", file)} ${folder}`,
		{ words: "image" },
	),
	docker("docker_images", "Images on the VM", {}, () => sh`${D} images`),
	docker(
		"docker_pull",
		"Download an image",
		{ image: name("Image") },
		({ image }) => sh`${D} pull ${image}`,
		{ words: "image" },
	),
	docker(
		"docker_push",
		"Send an image to its registry",
		{ image: name("Image") },
		({ image }) => sh`${D} push ${image}`,
		{ words: "image" },
	),
	docker(
		"docker_tag",
		"Give an image another name",
		{ image: name("Image"), as: name("New name") },
		(args) => sh`${D} tag ${args.image} ${args.as}`,
		{ words: "image" },
	),
	docker(
		"docker_remove_image",
		"Delete an image",
		{ image: name("Image") },
		({ image }) => sh`${D} rmi ${image}`,
		{ words: "image rmi" },
	),
	docker(
		"docker_history",
		"Layers of an image and their size",
		{ image: name("Image") },
		({ image }) => sh`${D} history ${image}`,
		{ words: "image" },
	),
	docker(
		"docker_volumes",
		"Volumes, where containers keep their data",
		{},
		() => sh`${D} volume ls`,
		{ words: "data" },
	),
	docker(
		"docker_remove_volume",
		"Delete a volume AND THE DATA in it",
		{ volume: name("Its name") },
		({ volume }) => sh`${D} volume rm ${volume}`,
		{ words: "data" },
	),
	docker(
		"docker_networks",
		"Networks between containers",
		{},
		() => sh`${D} network ls`,
	),
	docker(
		"docker_create_network",
		"Make a network, so containers find each other by name",
		{ network: name("Its name") },
		({ network }) => sh`${D} network create ${network}`,
	),
	docker(
		"docker_clean",
		"Delete stopped containers, unused networks and loose images. Volumes stay",
		{},
		() => sh`${D} system prune -f && ${D} system df`,
		{ words: "prune space disk" },
	),
	compose(
		"compose_up",
		"Build and start the services of a compose file",
		{ services: maybe(names("Only these")) },
		({ services }) =>
			sh`${D} compose up -d --build ${services} && ${D} compose ps`,
	),
	compose(
		"compose_down",
		"Stop and remove the services of a compose file. Volumes stay",
		{},
		() => sh`${D} compose down`,
	),
	compose(
		"compose_list",
		"State of the services of a compose file",
		{},
		() => sh`${D} compose ps -a`,
	),
	compose(
		"compose_logs",
		"What the services of a compose file wrote",
		{ service: maybe(name("Only this one")), lines: num("How many", 100) },
		({ service, lines }) =>
			sh`${D} compose logs --no-color --tail ${lines} ${service}`,
	),
	compose(
		"compose_restart",
		"Restart services of a compose file",
		{ services: maybe(names("Only these")) },
		({ services }) => sh`${D} compose restart ${services}`,
	),
	compose(
		"compose_check",
		"Whether a compose file is right",
		{},
		() => sh`${D} compose config --quiet && echo "It is right"`,
	),
	compose(
		"compose_exec",
		"Run a command inside a service of a compose file",
		{
			service: name("The service"),
			command: text("The command, as in a shell"),
		},
		({ service, command }) =>
			sh`${D} compose exec -T ${service} sh -c ${command}`,
	),
];

function many(option_, values = []) {
	return raw(
		[values]
			.flat()
			.map((value) => option(option_, value).text)
			.join(" "),
	);
}
