#include <arpa/inet.h>
#include <assert.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef __APPLE__
#include <net/if_dl.h>
typedef struct sockaddr_dl link_address;
#else
#include <netpacket/packet.h>
typedef struct sockaddr_ll link_address;
#endif
#include "fs/netlink.h"
#include "kernel/errno.h"

#define FIXTURE_SIZE 6

// Interfaces that do not depend on the machine: lo and eth0, each with a
// link, an IPv4 and an IPv6 address.
struct fixture {
    struct ifaddrs list[FIXTURE_SIZE];
    link_address links[2];
    struct sockaddr_in ipv4[2], masks4[2];
    struct sockaddr_in6 ipv6[2], masks6[2];
};

static void make_fixture(struct fixture *fixture, bool with_ipv6);
static unsigned check_dump(const struct ifaddrs *interfaces, uint16_t type, uint8_t family);

int main(void) {
    struct fixture fixture;
    make_fixture(&fixture, true);
    assert(check_dump(fixture.list, RTM_GETLINK_, 0) == 2);
    assert(check_dump(fixture.list, RTM_GETADDR_, 0) == 4);
    assert(check_dump(fixture.list, RTM_GETADDR_, 2) == 2);
    assert(check_dump(fixture.list, RTM_GETADDR_, 10) == 2);
    // A machine without IPv6 answers an IPv6 dump with an empty list.
    make_fixture(&fixture, false);
    assert(check_dump(fixture.list, RTM_GETLINK_, 0) == 2);
    assert(check_dump(fixture.list, RTM_GETADDR_, 0) == 2);
    assert(check_dump(fixture.list, RTM_GETADDR_, 10) == 0);

    // This machine's own interfaces: every one has links and IPv4 loopback,
    // IPv6 only where the kernel has it.
    struct ifaddrs *interfaces;
    assert(getifaddrs(&interfaces) == 0);
    assert(check_dump(interfaces, RTM_GETLINK_, 0) > 0);
    assert(check_dump(interfaces, RTM_GETADDR_, 0) > 0);
    assert(check_dump(interfaces, RTM_GETADDR_, 2) > 0);
    unsigned ipv6 = check_dump(interfaces, RTM_GETADDR_, 10);
    fprintf(stderr, "IPv6 addresses on this machine: %u\n", ipv6);
    struct nlmsghdr_ request = {.type = 17, .sequence = 7, .flags = NLM_F_REQUEST_};
    assert(!netlink_route_supports(&request));
    void *data;
    size_t length;
    assert(netlink_route_dump(&request, 0, 42, NULL, &data, &length) == 0);
    struct nlmsghdr_ *error = data;
    assert(error->type == NLMSG_ERROR_ && error->sequence == 7 && error->port == 42);
    int32_t code;
    memcpy(&code, error + 1, sizeof(code));
    assert(code == _EOPNOTSUPP);
    assert(length == sizeof(*error) + sizeof(code) + sizeof(request));
    free(data);
    freeifaddrs(interfaces);
    puts("NETLINK_ROUTE_PASS");
}

static void make_fixture(struct fixture *fixture, bool with_ipv6) {
    static const char *names[] = {"lo", "eth0"};
    static const char *ipv4[] = {"127.0.0.1", "10.0.0.5"};
    static const char *masks4[] = {"255.0.0.0", "255.255.255.0"};
    static const char *ipv6[] = {"::1", "fe80::1234"};
    static const char *masks6[] = {"ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff", "ffff:ffff:ffff:ffff::"};
    memset(fixture, 0, sizeof(*fixture));
    size_t next = 0;
    for (int i = 0; i < 2; i++) {
        unsigned flags = IFF_UP | IFF_RUNNING | (i ? IFF_MULTICAST : IFF_LOOPBACK);
        link_address *link = &fixture->links[i];
#ifdef __APPLE__
        link->sdl_family = AF_LINK;
        link->sdl_index = i + 1;
        link->sdl_alen = i ? 6 : 0;
        link->sdl_data[0] = 2;
#else
        link->sll_family = AF_PACKET;
        link->sll_ifindex = i + 1;
        link->sll_halen = i ? 6 : 0;
        link->sll_addr[0] = 2;
#endif
        fixture->list[next++] = (struct ifaddrs) {.ifa_name = (char *) names[i], .ifa_flags = flags,
            .ifa_addr = (void *) link};
        fixture->ipv4[i].sin_family = fixture->masks4[i].sin_family = AF_INET;
        assert(inet_pton(AF_INET, ipv4[i], &fixture->ipv4[i].sin_addr) == 1);
        assert(inet_pton(AF_INET, masks4[i], &fixture->masks4[i].sin_addr) == 1);
        fixture->list[next++] = (struct ifaddrs) {.ifa_name = (char *) names[i], .ifa_flags = flags,
            .ifa_addr = (void *) &fixture->ipv4[i], .ifa_netmask = (void *) &fixture->masks4[i]};
        if (!with_ipv6) continue;
        fixture->ipv6[i].sin6_family = fixture->masks6[i].sin6_family = AF_INET6;
        assert(inet_pton(AF_INET6, ipv6[i], &fixture->ipv6[i].sin6_addr) == 1);
        assert(inet_pton(AF_INET6, masks6[i], &fixture->masks6[i].sin6_addr) == 1);
        fixture->list[next++] = (struct ifaddrs) {.ifa_name = (char *) names[i], .ifa_flags = flags,
            .ifa_addr = (void *) &fixture->ipv6[i], .ifa_netmask = (void *) &fixture->masks6[i]};
    }
    for (size_t i = 0; i + 1 < next; i++) fixture->list[i].ifa_next = &fixture->list[i + 1];
}

// Checks every message of a dump and returns how many there were.
static unsigned check_dump(const struct ifaddrs *interfaces, uint16_t type, uint8_t family) {
    struct nlmsghdr_ request = {
        .type = type, .sequence = 123, .flags = NLM_F_REQUEST_ | NLM_F_DUMP_,
    };
    assert(netlink_route_supports(&request));
    void *data;
    size_t length;
    assert(netlink_route_dump(&request, family, 42, interfaces, &data, &length) == 0);
    unsigned count = 0, expected = 0;
    bool loopback = false;
    for (const struct ifaddrs *interface = interfaces; interface; interface = interface->ifa_next) {
        if (!interface->ifa_addr) continue;
        int af = interface->ifa_addr->sa_family;
        if (type == RTM_GETADDR_ &&
            ((af == AF_INET && (!family || family == 2)) || (af == AF_INET6 && (!family || family == 10))))
            expected++;
    }
    for (size_t offset = 0; offset < length;) {
        struct nlmsghdr_ *message = (void *) ((uint8_t *) data + offset);
        assert(message->sequence == 123 && message->port == 42);
        assert(message->length >= sizeof(*message) && message->length % 4 == 0);
        assert(message->length <= length - offset);
        assert(message->flags == NLM_F_MULTI_);
        if (message->type == NLMSG_DONE_) {
            assert(offset + message->length == length);
            break;
        }
        count++;
        assert(message->type == (type == RTM_GETLINK_ ? RTM_NEWLINK_ : RTM_NEWADDR_));
        uint8_t *body = (void *) (message + 1);
        size_t body_length = type == RTM_GETLINK_ ? 16 : 8;
        uint32_t index;
        memcpy(&index, body + 4, sizeof(index));
        assert(index > 0);
        bool name = false, address = false;
        for (size_t pos = sizeof(*message) + body_length; pos < message->length;) {
            uint16_t header[2];
            memcpy(header, (uint8_t *) message + pos, sizeof(header));
            assert(header[0] >= 4 && header[0] <= message->length - pos);
            const uint8_t *value = (uint8_t *) message + pos + 4;
            if (type == RTM_GETLINK_ && header[1] == 3) {
                assert(header[0] > 4 && value[header[0] - 5] == 0);
                name = true;
            }
            if (type == RTM_GETADDR_ && header[1] == 2) {
                assert(body[0] == 2 || body[0] == 10);
                assert(!family || body[0] == family);
                assert(header[0] == (body[0] == 2 ? 8 : 20));
                if (body[0] == 10 && value[0] == 0xfe && (value[1] & 0xc0) == 0x80) assert(body[3] == 253);
                if (body[0] == 2 && value[0] == 127) {
                    assert(body[1] == 8 && body[3] == 254);
                    loopback = true;
                }
                address = true;
            }
            pos += (header[0] + 3) & ~3;
        }
        assert(type == RTM_GETLINK_ ? name : address);
        offset += message->length;
    }
    if (type == RTM_GETADDR_) {
        assert(count == expected);
        if (family != 10) assert(loopback);
    }
    free(data);
    return count;
}
