import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import {
  GRPC_LOADER_OPTIONS,
  GRPC_PACKAGES,
  GRPC_PROTO_PATHS,
} from '@lokshala/contracts';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const bindUrl = process.env.LEARNING_GRPC_BIND || '0.0.0.0:50053';
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: GRPC_PACKAGES.LEARNING,
      protoPath: GRPC_PROTO_PATHS.LEARNING,
      url: bindUrl,
      loader: GRPC_LOADER_OPTIONS,
    },
  });

  app.enableShutdownHooks();
  await app.listen();
  new Logger('Bootstrap').log(`learning-service gRPC listening on ${bindUrl}`);
}

void bootstrap();
