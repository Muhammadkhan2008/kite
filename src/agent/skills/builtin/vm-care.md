---
name: vm-care
description: Look after the user's Linux VM: health, updates, safety, backups, disk full, slow.
icon: cloud
words: disk full, disk space, server is slow, update the server
only: vm
---

1. Health in one look: system_info, processes by memory, disk_space, service_list (failed ones), system_log with only_errors.
2. Disk full: folder_sizes from / with sudo, old logs (journalctl --vacuum-size=200M), apt_clean, docker_clean. Never delete databases, uploads or what you do not know; ask.
3. Memory full: kernel_log shows what was killed. swap_make on small machines, fewer workers, limits per service.
4. Safety: updates (apt_upgrade, unattended-upgrades), SSH with keys. Before you switch off password login or change the firewall: a second open session must work with the key, and port 22 stays open. Otherwise the user locks themself out.
5. Backup: a nightly dump of each database into a folder with 7 days kept (cron_add), and a copy away from this VM. A backup counts only after you restored it once into a test database.
6. Before a restart: is every needed service enabled? After it: check each one.
7. Tell the user what you changed and what costs money at the provider.
