module "network" {
  source = "./modules/network"
}

module "compute" {
  source = "./modules/compute"
  sg_id  = module.network.sg_id
  tg_arn = module.network.tg_arn
}

module "data" {
  source = "./modules/data"
}
