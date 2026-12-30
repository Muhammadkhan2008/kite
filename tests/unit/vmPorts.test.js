import { beforeEach, describe, expect, it, vi } from "vitest";
import { listening } from "vm/ports";

const { capture } = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock("vm/remote", () => ({ capture, noConnection: vi.fn() }));

const vm = { id: "p1" };

beforeEach(() => capture.mockReset());

describe("websites and APIs that wait on a VM", () => {
	it("reads them from ss, with their programs", async () => {
		capture.mockResolvedValue({
			output: `State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess
LISTEN 0      4096   127.0.0.53%lo:53    0.0.0.0:*    users:(("systemd-resolve",pid=300,fd=15))
LISTEN 0      511          0.0.0.0:80    0.0.0.0:*    users:(("nginx",pid=812,fd=6),("nginx",pid=810,fd=6))
LISTEN 0      128          0.0.0.0:22    0.0.0.0:*    users:(("sshd",pid=700,fd=3))
LISTEN 0      244        127.0.0.1:5432  0.0.0.0:*    users:(("postgres",pid=900,fd=5))
LISTEN 0      511                *:3000        *:*    users:(("node",pid=4242,fd=18))
LISTEN 0      511             [::]:80       [::]:*
LISTEN 0      100    172.31.4.9%ens5:8000 0.0.0.0:*   users:(("python3",pid=5,fd=3))
`,
		});
		expect(await listening(vm)).toEqual([
			{ port: 80, program: "nginx" },
			{ port: 3000, program: "node" },
			{ port: 8000, program: "python3" },
		]);
	});

	it("reads them from netstat, where names may be missing", async () => {
		capture.mockResolvedValue({
			output: `Active Internet connections (only servers)
Proto Recv-Q Send-Q Local Address           Foreign Address         State       PID/Program name
tcp        0      0 0.0.0.0:22              0.0.0.0:*               LISTEN      -
tcp        0      0 127.0.0.1:4000          0.0.0.0:*               LISTEN      77/node
tcp        0      0 :::8080                 :::*                    LISTEN      -
`,
		});
		expect(await listening(vm)).toEqual([
			{ port: 4000, program: "node" },
			{ port: 8080, program: "" },
		]);
	});
});
