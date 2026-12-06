import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  async create(
    @Body('customerId') customerId: string, // مؤقتاً بنبعتها في الـ Body لحد ما نربط الـ Auth
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.create(customerId, dto);
  }

  @Get('customer/:customerId')
  async getCustomerOrders(@Param('customerId') customerId: string) {
    return this.ordersService.getCustomerOrders(customerId);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.ordersService.findOne(id);
  }
}
