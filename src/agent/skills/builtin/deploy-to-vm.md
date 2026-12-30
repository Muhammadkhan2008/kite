---
name: deploy-to-vm
description: Put a website or app on the user's Linux VM so that it runs by itself, behind nginx, with HTTPS when there is a domain.
icon: cloud_uploadbackup
words: deploy, nginx, systemd, go live, domain
only: vm
---

1. Look first: system_info, ports_open, service_list, disk_space. Do not disturb what already runs. If port 80 is in use, find out by what and ask.
2. Put the program in its own folder in the home folder. Install only what it needs to run. On less than 1 GB of free memory make swap first (swap_make), and build one thing at a time.
3. Settings and secrets in .env with mode 600, never in the code or in the service file.
4. Database on the same VM listens on 127.0.0.1 only (postgres_install).
5. The backend listens on 127.0.0.1 and runs as a systemd service (service_create), not in a terminal. Check service_status and service_log.
6. Static pages with deploy_static and nginx_site; the backend behind it under /api. Without a domain the site is at http://<address of the VM>.
7. Reach it from outside: ask the public address (public_address), then http_request to it. When it works locally but not from outside, the provider's firewall (AWS: security group) does not let port 80 in; the user opens it there. Say exactly which port and where.
8. With a domain that already leads to the VM: https_certificate.
9. Restart the service and check again; systemctl is-enabled says whether it survives a restart of the VM.
10. Tell the user the address, how to update, where the logs are and how to make a backup.
