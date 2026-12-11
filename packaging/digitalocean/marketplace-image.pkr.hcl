# Caxton DigitalOcean Marketplace 1-Click image.
# Prerequisites: packer, DIGITALOCEAN_TOKEN, and a release tarball (see scripts/build-release-tarball.sh).
#
#   cd packaging/digitalocean
#   ./scripts/build-release-tarball.sh
#   packer init config.pkr.hcl
#   packer build -var "release_tarball=./dist/caxton-release.tgz" marketplace-image.pkr.hcl

variable "do_token" {
  type      = string
  default   = env("DIGITALOCEAN_TOKEN")
  sensitive = true
}

variable "image_name" {
  type    = string
  default = "caxton-24-04-{{timestamp}}"
}

variable "region" {
  type    = string
  default = "nyc3"
}

variable "size" {
  type    = string
  # Smallest suitable size so all Droplet plans remain available for the 1-Click.
  default = "s-1vcpu-1gb"
}

variable "release_tarball" {
  type        = string
  description = "Path to caxton-release.tgz from scripts/build-release-tarball.sh"
}

variable "caxton_version" {
  type    = string
  default = "1.0.0"
}

source "digitalocean" "caxton" {
  api_token     = var.do_token
  image         = "ubuntu-24-04-x64"
  region        = var.region
  size          = var.size
  ssh_username  = "root"
  snapshot_name = var.image_name
  tags          = ["marketplace", "caxton"]
}

build {
  name    = "caxton-marketplace"
  sources = ["source.digitalocean.caxton"]

  provisioner "shell" {
    inline = ["cloud-init status --wait || true"]
  }

  # SCP needs destination dirs to exist before uploading a directory tree.
  provisioner "shell" {
    inline = [
      "mkdir -p /opt/caxton-bundle /tmp/caxton-starter",
    ]
  }

  provisioner "file" {
    source      = "files/etc/"
    destination = "/etc/"
  }

  provisioner "file" {
    source      = "files/var/"
    destination = "/var/"
  }

  provisioner "file" {
    source      = "files/opt/caxton/"
    destination = "/opt/caxton-bundle/"
  }

  provisioner "file" {
    source      = "starter/"
    destination = "/tmp/caxton-starter/"
  }

  provisioner "file" {
    source      = var.release_tarball
    destination = "/tmp/caxton-release.tgz"
  }

  provisioner "shell" {
    environment_vars = [
      "DEBIAN_FRONTEND=noninteractive",
      "LC_ALL=C",
      "LANG=en_US.UTF-8",
      "CAXTON_VERSION=${var.caxton_version}",
    ]
    scripts = [
      "scripts/01-packages.sh",
      "scripts/02-install-caxton.sh",
      "scripts/03-nginx-ufw.sh",
      "scripts/04-systemd.sh",
      "scripts/05-motd-and-firstboot.sh",
      "scripts/90-cleanup.sh",
      "scripts/99-img-check.sh",
    ]
  }
}
