/**
 * Models that run on a phone. `tools` marks the ones the agent can drive;
 * the others work in Ask mode.
 */
export const OFFLINE_MODELS = [
	{
		id: "qwen2.5-coder:1.5b",
		name: "Qwen 2.5 Coder 1.5B",
		size: "1.0 GB",
		ram: 3,
		tools: true,
		note: "Best start for coding on a phone",
	},
	{
		id: "qwen3:1.7b",
		name: "Qwen 3 1.7B",
		size: "1.4 GB",
		ram: 4,
		tools: true,
		note: "Thinks before answering, good with the agent",
	},
	{
		id: "llama3.2:1b",
		name: "Llama 3.2 1B",
		size: "1.3 GB",
		ram: 3,
		tools: true,
		note: "Small and quick for chat",
	},
	{
		id: "qwen2.5-coder:3b",
		name: "Qwen 2.5 Coder 3B",
		size: "1.9 GB",
		ram: 6,
		tools: true,
		note: "Better code, needs a stronger phone",
	},
	{
		id: "llama3.2:3b",
		name: "Llama 3.2 3B",
		size: "2.0 GB",
		ram: 6,
		tools: true,
		note: "Good general chat",
	},
	{
		id: "gemma3:1b",
		name: "Gemma 3 1B",
		size: "0.8 GB",
		ram: 2,
		tools: false,
		note: "Tiny, Ask mode only",
	},
];
